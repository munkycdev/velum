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
- ❌ No “AI knows you better than you know yourself” nonsense

If something cannot be explained, revised, or traced back to its source, it does not belong here.

---

## Core Concepts

Velum is organized around a small set of durable ideas:

### Notes
Free‑form written conversations. Notes are the primary source of truth. Everything else builds on them.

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
- Uses explicit context (notes, profile, evidence)
- Stores what it used and how it reasoned
- Asks when uncertain instead of inventing confidence

AI assists reflection; it does not replace judgment.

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

## Status

This project is under active development.

Early stages focus on:
- Correct data ownership
- Calm, understandable UI
- Foundations that support long‑term trust

Features arrive deliberately.

---

## License

License information will be added later.

