# AGENTS.md

Spine is a single-user, self-hosted, offline-first Personal Operating System. Read the pointers below when entering a branch of work, and keep living context files accurate whenever behavior, domain language, or roadmap status changes.

## Context Pointers

- [PRODUCT.md](./PRODUCT.md) — product purpose, target platforms (Android daily driver + iOS Simulator), and locked-in architectural constraints.
- [DESIGN.md](./DESIGN.md) — visual design system, 20 open-source themes, layout patterns (`HeroBanner`, Bottom Dock, Hub→Chat), and UI guardrails.
- [GLOSSARY.md](./GLOSSARY.md) — canonical domain vocabulary (`_Avoid_` lists retired or ambiguous synonyms). Read before naming new types, tables, or UI labels.
- [docs/01-PRD.md](./docs/01-PRD.md) — full 17-module target specification.
- [docs/02-ARCHITECTURE.md](./docs/02-ARCHITECTURE.md) — implemented system architecture, auth, and crypto boundaries.
- [docs/03-SCHEMA-AND-SYNC.md](./docs/03-SCHEMA-AND-SYNC.md) — SQLite/Postgres tables, entity registry, and delta-sync rules.
- [docs/04-ROADMAP-SLICES.md](./docs/04-ROADMAP-SLICES.md) — granular `SPINE-MAJOR.MINOR.PATCH` milestones and current completion status.
- [docs/05-FEATURE-MATRIX.md](./docs/05-FEATURE-MATRIX.md) — planned module-by-module feature matrix.

## Architectural Guardrails

- **Local-first & deterministic core:** Every module reads and writes local SQLite (`WAL` mode) first and queues mutations in `local_sync_outbox`. Core workflows work 100% offline without any LLM/API key.
- **Zero-knowledge boundary:** Vault items and encrypted Journal entries are encrypted client-side with Argon2id + AES-256-GCM. Server workers, sync endpoints, and future AI (`SPINE-3.0.x`) only ever see opaque ciphertext.
- **Safety whitelist on Blocking:** Enforced Blocking Action Gates and future OS-level blockers always preserve access to Dialer, UPI/Banking, Maps, Camera, and Emergency SOS.
- **Finance money representation:** Store all INR amounts as integer paise; never use floating-point numbers for money.

## Engineering Methodology (for AI Agents & Contributors)

- **Type-first invariants (Matt Pocock):** Model domain boundaries with Zod schemas (`packages/types/src/entity-specs.ts`, form schemas) as the single source of truth; derive TypeScript types and runtime validation from one place, write red-green unit tests for domain rules, and strictly reuse [GLOSSARY.md](./GLOSSARY.md) terms.
- **Good-taste simplicity (Linus Torvalds):** Prefer clean data structures over special-case `if/else` chains; keep functions shallow with early returns, eliminate dead code and redundant wrappers, and preserve clear ownership boundaries (e.g., Remote Mac daemon stays decoupled from Spine Vault/Sync).
- **Tight verification loops (Andrej Karpathy):** Make minimal, verifiable changes, never swallow errors silently, and run `pnpm lint`, `pnpm typecheck`, and the affected Vitest suites after every batch of edits before declaring work done.

## Living Documentation Rule

Whenever you ship a feature, change a requirement, or introduce a domain concept, update the affected context file in the same change:

1. **New or changed domain term** → update [GLOSSARY.md](./GLOSSARY.md) inline using its format.
2. **Completed or re-scoped slice** → check off or update [docs/04-ROADMAP-SLICES.md](./docs/04-ROADMAP-SLICES.md), and keep [PRODUCT.md](./PRODUCT.md), [docs/01-PRD.md](./docs/01-PRD.md), and [docs/05-FEATURE-MATRIX.md](./docs/05-FEATURE-MATRIX.md) aligned.
3. **Schema or sync protocol change** → update [docs/03-SCHEMA-AND-SYNC.md](./docs/03-SCHEMA-AND-SYNC.md) and [docs/02-ARCHITECTURE.md](./docs/02-ARCHITECTURE.md).
