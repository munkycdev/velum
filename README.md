# Velum

Velum is a calm, trust‑oriented system for reflection, identity, and understanding.

It is designed for people in moments of transition — career shifts, growth phases, identity re‑alignment — where thinking clearly matters more than optimizing output.

Velum is not a productivity tool. It is not a résumé generator. It is not an AI oracle.

It is a **place to think**, with structure that emerges over time.

---

## What Velum Is

At its core, Velum helps you:
- Capture thoughts in writing without forcing premature structure
- Gradually organize lived experience into coherent narratives
- Build understanding that is grounded in evidence, not vibes
- Work with AI as a *thought partner*, not an authority

The product philosophy is simple:

> Dump first. Shape later. Understand slowly.

---

## What Velum Is Not

Velum intentionally avoids several common patterns:
- ❌ No gamification
- ❌ No forced frameworks or templates
- ❌ No auto‑generated meaning without provenance
- ❌ No "AI knows you better than you know yourself" nonsense

If something cannot be explained, revised, or traced back to its source, it does not belong here.

---

## Core Concepts

Velum is organized around a small set of durable ideas:

### Notes (Conversations)
AI-assisted conversation threads — the primary unit of thinking. Notes are the source of truth. Everything else builds on them. Conversations can have nullable titles (supporting "dump first, shape later"), and messages are immutable once persisted.

### Summaries
Derived artifacts that describe what was discussed in a conversation. Summaries maintain full provenance (which messages they were derived from), support versioning with append-only history, and are automatically regenerated when conversations change.

### Profile
Stable identity context — values, preferences, goals, tone — that anchors reflection over time.

### Experience
Lightweight structure for real‑world history (jobs, projects, moments) without forcing résumé polish.

### Understanding
Derived themes, claims, and canon that emerge *from* notes and experiences, always with evidence.

### Search
A supporting capability for retrieval, not the core product.

---

## AI Philosophy

AI in Velum is deliberately constrained.

When introduced, AI:
- Responds inside conversations
- Uses explicit context (recent messages, summaries, profile)
- Stores what it used and how it reasoned (model, token counts)
- Asks when uncertain instead of inventing confidence

**Summaries are evidence-safe**: they describe what was discussed, capture explicit decisions, and list open questions—but they never interpret, advise, or extrapolate beyond what was actually said.

AI assists reflection; it does not replace judgment.

---

## Technical Stack

- **Runtime**: .NET 10, ASP.NET Core
- **Database**: SQL Server (Azure SQL in production)
- **Architecture**: Clean architecture monolith (Domain, Application, Infrastructure, Web)
- **API**: RESTful controllers with OpenAPI/Swagger documentation
- **Background Jobs**: IHostedService with database-backed job queue
- **Testing**: xUnit, Shouldly, NSubstitute, EF Core InMemory, Testcontainers, WebApplicationFactory

---

## API Endpoints

### Health & Users
| Method | Route | Description |
|--------|-------|-------------|
| GET | `/api/health` | Health check |
| GET | `/api/users/me` | Current authenticated user |

### Conversations
| Method | Route | Description |
|--------|-------|-------------|
| POST | `/api/conversations` | Create conversation |
| GET | `/api/conversations` | List recent conversations |
| GET | `/api/conversations/{id}` | Get conversation |
| PATCH | `/api/conversations/{id}` | Update title |
| DELETE | `/api/conversations/{id}` | Delete conversation |
| GET | `/api/conversations/{id}/messages` | Get messages |
| POST | `/api/conversations/{id}/messages` | Add message + get AI response |

### Summaries
| Method | Route | Description |
|--------|-------|-------------|
| GET | `/api/conversations/{id}/summaries/current` | Get current summary |
| GET | `/api/conversations/{id}/summaries` | Get summary history |
| GET | `/api/conversations/{id}/summaries/{summaryId}` | Get specific summary |
| POST | `/api/conversations/{id}/summaries/regenerate` | Trigger regeneration |

Swagger UI available at `/swagger` in development.

---

## Development Approach

Velum is built **local‑first**:
- Local development uses Docker‑hosted SQL Server
- EF Core migrations are the schema source of truth
- Dev authentication is used until late in the project

The codebase is designed so cloud infrastructure and production auth can be introduced later with minimal disruption.

---

## Working With AI Agents

This repository is designed to be worked on collaboratively with AI coding agents.

Before making changes, **read `AGENTS.md`**.

That file defines:
- Architectural rules
- Scope boundaries
- User‑scoping requirements
- How to behave when instructions are unclear

If an instruction conflicts with `AGENTS.md`, **AGENTS.md wins**.

---

## Project Status

| Stage | Description | Status |
|-------|-------------|--------|
| 1 | Conversation Foundation | ✅ Complete |
| 2 | Profile Module | Not Started |
| 3 | Experience Module | Not Started |
| 4 | Understanding Foundation | Not Started |
| 5 | AI Provider Integration | Foundation Complete |
| 6 | Search Module | Not Started |

**Test Coverage**: 184 tests (130 unit, 54 integration), all passing.

See `docs/ImplementationPlan.md` for detailed stage descriptions and `docs/TechnicalDesign.md` for technical details.

---

## License

License information will be added later.
