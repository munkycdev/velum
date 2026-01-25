# Velum – Technical Design

## Purpose
This document describes the **technical architecture and infrastructure design** for Velum at a planning level. It intentionally avoids implementation detail and code in order to preserve architectural clarity and optionality.

The goal is a system that is:
- Calm and reliable
- Secure by default
- Economical to operate
- Capable of evolving into a multi‑user product

---

## High‑Level Architecture

Velum is designed as a **well‑structured monolith** hosted in a single Azure App Service, with strong internal boundaries.

### Core Characteristics
- One deployable unit
- Clear separation of concerns internally
- Background processing via IHostedService
- Event‑driven derived data updates

This approach minimizes operational complexity while preserving long‑term flexibility.

### Solution Structure

```
Velum.Domain           — Entities, enums, domain events, domain logic (no dependencies)
Velum.Application      — Interfaces, DTOs, application services
Velum.Infrastructure   — EF Core, repositories, external service implementations
Velum.Web              — ASP.NET Core host, middleware, API endpoints, controllers
```

---

## Hosting & Platform

### Compute
- **Azure App Service (Linux)**
- Hosts:
  - ASP.NET Core Web API
  - IHostedService for background job processing

### Runtime
- .NET 10 (current at time of implementation)
- C# throughout

### Background Processing
- **IHostedService** running in the same process
- Database-backed job queue for durability
- Used for:
  - Conversation summarization
  - Future: Theme extraction, canon updates, search indexing

Background work is asynchronous and non‑blocking.

---

## Data Storage

### Primary Store
- **Azure SQL Database**
- Structured, relational model
- Designed for multi‑user tenancy from day one

### Blob Storage
- **Azure Blob Storage**
- Used for:
  - Attachments
  - Exports
  - Generated artifacts

### Search & Retrieval
- **Azure AI Search** (planned)
- Indexes:
  - Conversation message chunks
  - Markdown artifacts
  - Summaries and derived memory

Search is always scoped by user identity.

---

## Data Model

### Core Entities

#### User
The identity anchor for all user-scoped data.

| Column | Type | Notes |
|--------|------|-------|
| UserId | Guid | Primary key |
| ExternalSubject | string(256) | Auth provider subject (unique) |
| CreatedAt | DateTime | UTC timestamp |

#### Conversation
The primary unit of thinking—a thread of messages.

| Column | Type | Notes |
|--------|------|-------|
| ConversationId | Guid | Primary key |
| UserId | Guid | FK to User (cascade delete) |
| Title | string(500)? | Nullable, user-editable title (may be auto-generated) |
| LastRegenerationRequestedAtUtc | DateTime? | For rate limiting |
| CreatedAt | DateTime | UTC timestamp |
| UpdatedAt | DateTime | Updated on any message add |

Indexes: (UserId), (UserId, UpdatedAt)

#### Message
Individual messages within a conversation. **Immutable once persisted.**

| Column | Type | Notes |
|--------|------|-------|
| MessageId | Guid | Primary key |
| ConversationId | Guid | FK to Conversation (cascade delete) |
| SequenceNumber | int | Deterministic ordering (1-based) |
| Role | string(20) | "User", "Assistant", or "System" |
| Content | nvarchar(max) | Message content |
| CreatedAt | DateTime | UTC timestamp |

Indexes: Unique (ConversationId, SequenceNumber)

#### ConversationSummary
AI-generated summaries with full versioning and provenance tracking.

| Column | Type | Notes |
|--------|------|-------|
| SummaryId | Guid | Primary key |
| ConversationId | Guid | FK to Conversation (cascade delete) |
| SummarizationJobId | Guid? | FK to SummarizationJob |
| Content | nvarchar(max) | Summary text |
| Version | int | Monotonically increasing version number |
| Status | string(20) | "Current", "Superseded", or "Invalidated" |
| ModelIdentifier | string(100) | AI model used for generation |
| CreatedAtUtc | DateTime | UTC timestamp |
| InvalidatedAtUtc | DateTime? | When invalidated (if applicable) |
| InvalidationReason | string(500)? | Why invalidated |

Indexes: (ConversationId, Status), (ConversationId, Version), (SummarizationJobId)

#### SummaryMessageReference
Junction table tracking which messages were used to generate each summary (provenance).

| Column | Type | Notes |
|--------|------|-------|
| SummaryId | Guid | FK to ConversationSummary (composite PK) |
| MessageId | Guid | FK to Message (composite PK) |
| SequenceOrder | int | Order in which messages were sent to AI |

Indexes: (MessageId) for reverse lookups

#### SummarizationJob
Background job queue for summary generation.

| Column | Type | Notes |
|--------|------|-------|
| JobId | Guid | Primary key |
| ConversationId | Guid | FK to Conversation (cascade delete) |
| UserId | Guid | User who owns the conversation |
| Status | string(20) | "Pending", "Processing", "Completed", "Failed" |
| Reason | string(500) | Why job was created |
| RetryCount | int | Number of retry attempts |
| MaxRetries | int | Maximum retries allowed (default 3) |
| LastError | string(2000)? | Last error message |
| ProcessingDurationMs | int? | Duration in milliseconds |
| CreatedAtUtc | DateTime | When job was created |
| UpdatedAtUtc | DateTime | Last status update |
| StartedAtUtc | DateTime? | When processing began |
| CompletedAtUtc | DateTime? | When completed or failed |

Indexes: (Status, CreatedAtUtc), (ConversationId, Status), (Status, UpdatedAtUtc)
Unique Filtered Index: (ConversationId) WHERE Status = 'Pending' — prevents duplicate pending jobs

### Design Decisions

- **Guid IDs**: All entities use Guid primary keys for distributed-friendly design
- **Sequence Numbers**: Messages use explicit sequence numbers rather than timestamps for deterministic ordering
- **Message Immutability**: Messages are immutable after persistence; enforced via `MarkAsInitialized()` pattern in domain entity
- **Nullable Title**: Conversation title is nullable to support "dump first, shape later" philosophy; may be auto-generated from content
- **System Role**: MessageRole includes System for future system prompts (User=0, Assistant=1, System=2)
- **Summary Versioning**: Append-only history with Status enum; only one Current per conversation
- **Provenance Tracking**: SummaryMessageReference links summaries to exact messages used
- **Job Deduplication**: Filtered unique index ensures only one Pending job per conversation
- **Cascade Deletes**: Deleting a conversation removes all messages, summaries, and jobs
- **User Scoping**: All queries at the repository level include UserId filter

---

## Background Job Infrastructure

### Design Philosophy
- **Database-backed queue**: Jobs are persisted, surviving restarts
- **Single-worker processing**: One IHostedService polls for jobs
- **Optimistic concurrency**: Job claiming uses status check to prevent races
- **Retry with backoff**: Failed jobs return to Pending until max retries exhausted
- **Stale job reclamation**: Processing jobs not updated within threshold are reclaimed

### Job Lifecycle

```
[Created] → Pending → Processing → Completed
                ↓           ↓
                ↓      (on failure)
                ↓           ↓
                ←───────────← (retry if count < max)
                            ↓
                         Failed (if retries exhausted)
```

### Configuration (BackgroundJobOptions)
| Setting | Default | Description |
|---------|---------|-------------|
| PollingInterval | 5 seconds | How often to check for pending jobs |
| StaleJobThreshold | 5 minutes | When to reclaim stuck processing jobs |
| StaleJobCheckInterval | 1 minute | How often to check for stale jobs |
| CompletedJobRetention | 7 days | How long to keep completed job records |

### Concurrency Safety
- **Deduplication**: Filtered unique index prevents duplicate pending jobs
- **Job Claiming**: Uses `WHERE Status = Pending` in update to prevent race conditions
- **Graceful degradation**: On unique constraint violation, returns existing job

---

## API Surface

### Design Principles
- RESTful controller-based APIs
- OpenAPI/Swagger documentation (available at `/swagger` in development)
- Consistent HTTP semantics (201 Created with Location headers, 204 NoContent, etc.)
- User scoping enforced—other users' resources return 404 (not 403) to prevent enumeration

### Endpoints

#### Health & Users
| Method | Route | Description | Auth |
|--------|-------|-------------|------|
| GET | `/health` | Legacy health check | No |
| GET | `/api/health` | Health check | No |
| GET | `/api/users/me` | Current user info | Yes |

#### Conversations
| Method | Route | Description | Auth |
|--------|-------|-------------|------|
| POST | `/api/conversations` | Create conversation | Yes |
| GET | `/api/conversations` | List recent conversations (supports `?limit=N`) | Yes |
| GET | `/api/conversations/{id}` | Get conversation by ID | Yes |
| PATCH | `/api/conversations/{id}` | Update conversation title | Yes |
| DELETE | `/api/conversations/{id}` | Delete conversation and all messages | Yes |

#### Messages
| Method | Route | Description | Auth |
|--------|-------|-------------|------|
| GET | `/api/conversations/{id}/messages` | Get messages (supports `?skip=N&take=M`) | Yes |
| POST | `/api/conversations/{id}/messages` | Add user message and get AI response | Yes |

#### Summaries
| Method | Route | Description | Auth |
|--------|-------|-------------|------|
| GET | `/api/conversations/{id}/summaries/current` | Get current summary with provenance | Yes |
| GET | `/api/conversations/{id}/summaries` | Get summary history | Yes |
| GET | `/api/conversations/{id}/summaries/{summaryId}` | Get specific summary | Yes |
| POST | `/api/conversations/{id}/summaries/regenerate` | Trigger summary regeneration | Yes |

### Regeneration Guardrails

The regeneration endpoint enforces rate limits to prevent abuse:
- **Conversation-level**: Minimum 60 seconds between requests per conversation
- **User-level**: Maximum 10 requests per hour per user
- **Duplicate prevention**: Rejects if Pending/Processing job already exists

HTTP response codes:
- `202 Accepted`: Job enqueued successfully
- `409 Conflict`: Pending/processing job already exists
- `429 Too Many Requests`: Rate limit exceeded

### Request/Response DTOs

Located in `Velum.Application.DTOs`:
- `CreateConversationRequest(Title?)` — Create new conversation
- `UpdateConversationRequest(Title?)` — Update conversation title
- `AddMessageRequest(Content)` — Add user message
- `ConversationResponse` — Conversation without messages
- `ConversationWithMessagesResponse` — Conversation with messages (reserved for future use)
- `MessageResponse` — Single message
- `ConversationExchangeResponse` — User message + AI response + metadata
- `AIMetadataResponse` — Model, prompt tokens, completion tokens
- `SummaryResponse` — Full summary with provenance (source message IDs)
- `SummaryHistoryItemResponse` — Brief summary for history listings
- `RegenerationResponse` — Job info when regeneration is triggered

---

## Identity & Access Control

### Authentication
- **Auth0** as the identity broker
- Identity providers:
  - Google
  - Microsoft Entra ID

### Authorization Model
- OIDC Authorization Code Flow
- Stable external subject mapped to internal UserId
- Every persisted entity is scoped by UserId

### User Resolution Flow
1. `UserResolutionMiddleware` intercepts authenticated requests
2. Extracts `sub` claim from authentication token
3. Calls `IUserService.GetOrCreateUserAsync()` to resolve/create user
4. Sets `UserContext.UserId` for the request scope
5. Services access current user via injected `UserContext`

Future enhancements may include:
- SQL Row‑Level Security
- Scoped sharing tokens

---

## Security Posture

Velum is designed as if it stores sensitive or regulated personal data.

### Core Principles
- Least privilege everywhere
- No implicit sharing
- Explicit provenance
- Defense in depth

### Key Controls
- Managed Identity for Azure resource access
- Secrets stored in Azure Key Vault
- Private Endpoints for data services
- Strict content sanitization for markdown
- CSP and secure headers enabled
- Minimal logging of sensitive content

---

## AI Integration

### Design Principles
- **Stateless Service**: AI service receives context, returns response, does not persist
- **Explicit Context Assembly**: Caller controls what context is provided
- **Traceable Responses**: AI metadata (model, tokens) captured with responses
- **Evidence-Safe Summaries**: Summaries describe without interpreting

### Context Assembly
The `IConversationService.AddUserMessageAndGetAIResponseAsync` method:
1. Persists user message
2. Retrieves recent messages (configurable count, default 20)
3. Retrieves active summary (if exists)
4. Assembles `AIContext` record
5. Calls `IAIService.GenerateResponseAsync`
6. Persists assistant response
7. Returns both messages plus AI metadata

### Summarization Pipeline
1. `MessageAppendedEvent` fires when message is added
2. `MessageAppendedEventHandler` invalidates current summary and enqueues job
3. `BackgroundJobService` polls for pending jobs
4. `SummarizationJobHandler` fetches messages, calls AI, persists new summary
5. New summary includes provenance (which messages were sent to the model)

### Message Selection Strategy
An abstraction enables configurable message selection for summarization:
- `IMessageSelectionStrategy` interface
- `AllMessagesStrategy` (current default): Selects all conversation messages
- Future strategies: windowing (last N messages), recency bias, topic filtering

### Summarization Prompt Philosophy
Summaries are **evidence-safe**:
- Describe what was discussed
- Capture explicit decisions made
- List open questions or unresolved topics
- **Never** interpret, advise, or extrapolate beyond the conversation

### AIContext Record
```
AIContext(
    RecentMessages: IReadOnlyList<Message>,
    Summary: ConversationSummary?,
    UserProfileContext: string?
)
```

### AIResponse Record
```
AIResponse(
    Content: string,
    Model: string,
    PromptTokens: int,
    CompletionTokens: int
)
```

### Current Implementation
- `StubAIService` provides deterministic responses for development/testing
- Real AI provider integration (Azure OpenAI) pending

### Future Extensions
- Profile context injection
- Custom behavioral rules
- Evidence tracking for derived content

---

## Domain Events

Velum uses the **Domain Events pattern** to enable loosely-coupled reactions to significant domain state changes. Events are raised by aggregate roots and dispatched after successful persistence.

### Design Principles
- **Events are domain concerns**: Raised by aggregate methods, not infrastructure
- **Dispatch after persistence**: Events only fire after `SaveChangesAsync` succeeds
- **Transient, not persisted**: Domain events are in-memory; not stored in the database
- **Handler-based dispatch**: Registered handlers invoked for each event type

### Event Types

| Event | Raised When | Data |
|-------|-------------|------|
| `ConversationCreatedEvent` | Conversation is created | ConversationId, UserId, Title |
| `MessageAppendedEvent` | Message added to conversation | ConversationId, UserId, MessageId, SequenceNumber, Role |
| `SummaryInvalidatedEvent` | Summary is invalidated | SummaryId, ConversationId, UserId, InvalidationReason |

### Implementation Pattern

**Aggregate Root (Conversation)**:
- Maintains private `_domainEvents` collection
- Exposes `DomainEvents` as read-only list
- Provides `ClearDomainEvents()` method
- Factory method `Create()` raises `ConversationCreatedEvent`
- Method `AddMessage()` raises `MessageAppendedEvent`

**Dispatcher Interface**:
```
IDomainEventDispatcher.DispatchAsync(IEnumerable<DomainEvent> events)
```

**Event Handler Interface**:
```
IDomainEventHandler<TEvent>.HandleAsync(TEvent domainEvent, CancellationToken)
```

**Current Handlers**:
- `ConversationCreatedEventHandler` — Logs conversation creation
- `MessageAppendedEventHandler` — Invalidates summary and enqueues regeneration job

### Repository Integration

The repository is responsible for:
1. Calling domain methods that raise events
2. Persisting the aggregate
3. Dispatching events after successful save
4. Clearing events from the aggregate

This ensures events are only dispatched when the underlying state change is durable.

### EF Core Configuration

The `DomainEvents` property on `Conversation` is explicitly ignored in EF Core configuration since domain events are transient and not persisted.

---

## Observability

### Structured Logging
- Event ID ranges for categorization:
  - 5000-5099: Background jobs
  - 5100-5199: Summarization
  - 5200-5299: Guardrails
- DataDog-ready structured properties (JobId, ConversationId, UserId, DurationMs, etc.)

### Metrics
- Application Insights integration
- Correlation IDs per request
- Background job visibility
- Processing duration tracking on jobs

Logs emphasize metadata and behavior, not content.

---

## Multi‑User Readiness

Although initially single‑user, the system is architected for future multi‑user support:
- UserId present on all domain entities
- No shared global state
- Per‑user search and AI scope
- Repository-level user scoping enforced

---

## Design Principle

**Operational calm is a feature.**

Velum prioritizes reliability, clarity, and correctness over novelty or premature optimization.
