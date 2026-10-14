# Spine — Personal Operating System

Open-source, self-hosted, offline-first Personal Operating System. The long-term
scope is a Second Brain, internal automation engine, zero-knowledge Vault, INR
double-entry finance, tasks/calendar/goals, habits, digital wellbeing, health,
job/email/contacts CRM, and reviews.

## Current State (`SPINE-0.1.x`)

Implemented end to end:

- Account auth (Argon2id, TOTP, backup codes, rotating refresh tokens)
- Zero-knowledge vault key hierarchy (Argon2id + AES-256-GCM, 24-word recovery,
  biometric-gated DEK on device)
- Offline SQLite store with FTS5 and an atomic sync outbox
- Delta sync with idempotent push, three-way field merges, conflict review,
  deferred pull cursors, and a dead-letter queue
- Single-source entity registry that generates local/server tables and payload
  validation
- Universal Inbox, entity links, automation rules, and in-app blocking alerts
  with verified completion
- Hono API on Node 24, SQLite or PostgreSQL, CI against real PostgreSQL
- Expo Router mobile app with a guarded first-run/auth flow

Not built yet: OS-level enforcement (Android overlay/Accessibility, iOS Screen
Time), Tauri desktop, browser extensions, email/IMAP ingestion, PDF parsing,
native autofill, widgets, passkeys, and AI. See
[docs/02-ARCHITECTURE.md](./docs/02-ARCHITECTURE.md) for the implemented
architecture and [docs/04-ROADMAP-SLICES.md](./docs/04-ROADMAP-SLICES.md) for
what comes next.

## Requirements

- Node.js **24**
- pnpm 12
- Optional: Docker (server + PostgreSQL) and a Postgres 16 instance for the
  integration tests

## Quick Start

```bash
pnpm install
pnpm lint
pnpm typecheck
pnpm test
```

Server (SQLite by default):

```bash
pnpm --filter @spine/server dev
```

Server against PostgreSQL:

```bash
DATABASE_URL=postgres://user:pass@localhost:5432/spine pnpm --filter @spine/server dev
```

Mobile (Expo):

```bash
pnpm --filter @spine/mobile start
```

Vault password setup/unlock uses native Argon2id and therefore requires a
development or production build rather than Expo Go. Build the development
client once, then use the Metro server above:

```bash
pnpm --filter @spine/mobile exec expo run:ios
# or: pnpm --filter @spine/mobile exec expo run:android
```

PostgreSQL integration tests (skipped unless the env var is set):

```bash
SPINE_TEST_DATABASE_URL=postgres://user:pass@localhost:5432/spine_test \
  pnpm --filter @spine/db test
```

Docker:

```bash
cd docker && docker compose up --build
```

Production startup requires `SPINE_PASSWORD_PEPPER`, a non-dev JWT secret of at
least 32 characters, and a non-dev master key. CORS is deny-by-default via
`SPINE_CORS_ORIGINS`; set `SPINE_TRUST_PROXY=1` only behind a trusted proxy.

## Documentation

- [PRD & Feature List](./docs/01-PRD.md) — target product, not current state
- [System Architecture](./docs/02-ARCHITECTURE.md) — what is built
- [Schema & Sync Protocol](./docs/03-SCHEMA-AND-SYNC.md) — real tables and sync rules
- [Roadmap Slices](./docs/04-ROADMAP-SLICES.md)
- [Feature Matrix](./docs/05-FEATURE-MATRIX.md) — planned coverage
