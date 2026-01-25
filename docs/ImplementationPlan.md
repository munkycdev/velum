# Velum Implementation Plan

This document defines the implementation roadmap for Velum. For details on what has been built, see `TechnicalDesign.md` and `AIDesign.md`.

---

## Stage 1 — Conversation Foundation

**Status: COMPLETE**

Established the core conversation system with AI integration foundation, including persistent conversations and messages, domain events, background job infrastructure, and summarization with full provenance tracking. See `TechnicalDesign.md` for technical details and `AIDesign.md` for AI behavior specifications.

---

## Stage 2 — Profile Module (Identity Memory)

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
- Profile data is ready to be injected into AI prompts

### Status: NOT STARTED

---

## Stage 3 — Experience Module (Structured History)

### Goal
Allow users to structure their professional or personal history without forcing polish. Experiences give shape to reflection.

### Scope
- Jobs CRUD
- Experiences CRUD under a job
- Optional linking of conversations to experiences

### Data Model
- Job (UserId, Company, Role, StartDate, EndDate)
- Experience (JobId, Title, Description, Outcomes)
- ExperienceConversationLink (ExperienceId, ConversationId)

### Exit Criteria
- Users can model real-world experience
- Conversations can be contextually attached to experiences

### Status: NOT STARTED

---

## Stage 4 — Understanding Foundation (No AI Yet)

### Goal
Lay the groundwork for derived understanding with explicit provenance. AI will assist later, but the model must exist first.

### Scope
- Themes
- Claims
- Canon facts
- Evidence links back to conversations and messages

### Principles
- Nothing is derived without evidence
- Understanding is revisable
- Manual creation is allowed before AI automation

### Exit Criteria
- Users can create themes and attach conversations as evidence
- The data model enforces provenance

### Status: NOT STARTED

---

## Stage 5 — AI Provider Integration

### Goal
Connect to real AI services for conversation responses and summarization.

### Scope
- Azure OpenAI integration
- Model selection and configuration
- Production prompt templates
- Token counting and limits

### Exit Criteria
- Real AI responses in conversations
- Summarization uses production models
- Cost tracking infrastructure in place

### Status: FOUNDATION COMPLETE (stub implementation exists)

---

## Stage 6 — Search Module

### Goal
Enable fast retrieval across conversations and experiences. Search is supportive, not core.

### Scope
- Full-text search over conversations and experiences
- Result snippets with context
- Azure AI Search integration

### Exit Criteria
- Search returns relevant, scoped results quickly

### Status: NOT STARTED

---

## Future Stage — Cloud Transition

### Goal
Move from local-first to production infrastructure with minimal disruption.

### Scope
- Azure SQL
- Production auth provider (Auth0)
- Infrastructure scripts and pipelines

### Exit Criteria
- Environment switch is configuration-driven
- No core code rewrites required

### Status: NOT STARTED
