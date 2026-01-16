# Velum Implementation Plan (Staged)

This document defines the staged implementation plan for Velum. Each stage is written as if it were its own standalone markdown file. We are keeping them together for now to avoid fragmentation, but they are intentionally structured so they can be split into one file per stage without rewriting content.

---

## Stage 0 — Local Development Scaffold + Dev Auth

### Goal
Establish a stable local development environment using Docker-hosted SQL Server, EF Core migrations, and dev authentication. This stage ensures Velum can boot, persist data, and correctly scope all data to a user before any product features are built.

### Scope
- Docker Desktop–hosted SQL Server
- EF Core DbContext and migrations
- Dev authentication via a stable local user identity
- Minimal UI shell with navigation

### Key Decisions
- SQL Server runs locally via docker-compose
- All user-scoped data uses a string-based UserId (GUID format)
- Dev auth is the default for local development
- Database migrations apply automatically in Development

### Exit Criteria
- `docker compose up -d` starts SQL Server
- `dotnet run` starts the web app
- Migrations apply successfully on startup
- A dev user is created or upserted in the database
- The UI displays the current dev user (debug-only)

---

## Stage 1 — Notes Module MVP (Source of Truth)

### Goal
Create a calm, low-friction space for written thinking. Notes are the primary source of truth in Velum and must be usable before any AI or derived understanding is introduced.

### Scope
- Note threads (lists of conversations)
- Note messages (user-authored only)
- Create, rename, and delete note threads
- Append messages to a thread
- Home page shows recent activity

### Data Model
- NoteThread (UserId, Title, CreatedAt, UpdatedAt)
- NoteMessage (ThreadId, UserId, Role, Content, CreatedAt)

### Exit Criteria
- A user can create a thread and add messages
- Notes persist across restarts
- All data is correctly scoped to the current user

---

## Stage 2 — Dev Auth Hardening + User Scoping

### Goal
Ensure all data access is correctly scoped to a user and that user identity is consistently available across the application.

### Scope
- Introduce `ICurrentUser` abstraction
- Centralize user resolution logic
- Enforce UserId filtering at the service layer

### Key Principles
- UI never decides who the current user is
- Services assume a valid current user
- No unauthenticated data access paths

### Exit Criteria
- All queries are user-scoped
- No data leakage is possible via URL manipulation

---

## Stage 3 — Profile Module (Identity Memory)

### Goal
Capture stable identity information that anchors reflection and future AI behavior. This is not a resume; it is identity context.

### Scope
- Profile editing UI
- Structured fields for values, preferences, goals, and tone
- Freeform notes field for nuance

### Data Model
- UserProfile (UserId, Summary, Values, Preferences, Goals, Notes, UpdatedAt)

### Exit Criteria
- Profile is editable and persisted
- Profile updates are timestamped
- Profile data is ready to be injected into AI prompts later

---

## Stage 4 — Experience Module (Structured History)

### Goal
Allow users to structure their professional or personal history without forcing polish. Experiences give shape to reflection.

### Scope
- Jobs CRUD
- Experiences CRUD under a job
- Optional linking of note threads to experiences

### Data Model
- Job (UserId, Company, Role, StartDate, EndDate)
- Experience (JobId, Title, Description, Outcomes)
- ExperienceNoteLink (ExperienceId, NoteThreadId)

### Exit Criteria
- Users can model real-world experience
- Notes can be contextually attached to experiences

---

## Stage 5 — Understanding Foundation (No AI Yet)

### Goal
Lay the groundwork for derived understanding with explicit provenance. AI will assist later, but the model must exist first.

### Scope
- Themes
- Claims
- Canon facts
- Evidence links back to notes and messages

### Principles
- Nothing is derived without evidence
- Understanding is revisable
- Manual creation is allowed before AI automation

### Exit Criteria
- Users can create themes and attach notes as evidence
- The data model enforces provenance

---

## Stage 6 — AI Thought Partner Integration

### Goal
Introduce AI as a reflective partner, not an oracle. AI outputs must be explainable and grounded in user data.

### Scope
- Assistant messages in note threads
- Prompt assembly using:
  - Recent messages
  - Profile context
  - Explicit behavioral rules
- Persist AI metadata (model, prompt hash, evidence used)

### Exit Criteria
- AI responses are stored and reviewable
- Context used for each response is traceable

---

## Stage 7 — Search Module

### Goal
Enable fast retrieval across notes and experiences. Search is supportive, not core.

### Scope
- Full-text search over notes and experiences
- Result snippets with context

### Exit Criteria
- Search returns relevant, scoped results quickly

---

## Future Stage — Cloud Transition

### Goal
Move from local-first to production infrastructure with minimal disruption.

### Scope
- Azure SQL
- Production auth provider
- Infrastructure scripts and pipelines

### Exit Criteria
- Environment switch is configuration-driven
- No core code rewrites required

