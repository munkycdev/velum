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
- Background processing via WebJobs
- Event‑driven derived data updates

This approach minimizes operational complexity while preserving long‑term flexibility.

---

## Hosting & Platform

### Compute
- **Azure App Service (Linux)**
- Hosts:
  - Blazor Web App (UI)
  - ASP.NET Core Web API (internal + future public APIs)
  - Continuous WebJobs for background processing

### Runtime
- .NET (current LTS at time of implementation)
- C# throughout

### Background Processing
- **Azure WebJobs** running in the same App Service
- Used for:
  - Summarization
  - Theme extraction
  - Canon updates
  - Search indexing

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

## Observability

- Application Insights
- Structured logging
- Correlation IDs per request
- Background job visibility

Logs emphasize metadata and behavior, not content.

---

## Multi‑User Readiness

Although initially single‑user, the system is architected for future multi‑user support:
- UserId present on all domain entities
- No shared global state
- Per‑user search and AI scope

---

## Design Principle

**Operational calm is a feature.**

Velum prioritizes reliability, clarity, and correctness over novelty or premature optimization.

