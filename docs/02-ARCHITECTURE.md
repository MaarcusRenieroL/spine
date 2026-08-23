# Spine — System Architecture & Self-Hosting Design

## 1. High-Level Topology
- **Client (Mobile `SPINE-0.1` to `SPINE-1.1` — Cross-Platform iOS + Android + SQLite):**
  - Local SQLite database (`WAL` mode + `FTS5`) stores all domain entities, offline seeded datasets (`free-exercise-db`, IFCT + USDA food staples), `entity_links`, `automation_rules`, and `local_sync_outbox`.
  - Crypto engine runs natively/WASM on device (`Argon2id` + `AES-256-GCM`).
  - **On-Device Enforcement & OS Hooks:**
    - *Android:* Overlay + Accessibility Service + UsageStats (for Blocking Alerts, Allowlist App Blocker, Reels/Shorts view detection, NSFW keyword/input blocking), Local VPN/DNS filter (NSFW domain blocking), Device Admin anti-tamper guard, System Autofill Service, SMS/Notification finance listener, and Ongoing Notification live timers.
    - *iOS:* Screen Time / FamilyControls shield + Content Blocker + Local DNS/VPN filter (Blocking Alerts, Allowlist, NSFW restrictions), AutoFill Credential Provider, Shortcuts hook (finance ingestion), Share Sheet extension, and Live Activities (Focus & Rest timers).
- **Backend (Modular Monolith):**
  - Lightweight single-process modular monolith + PostgreSQL (or SQLite selectable for ultra-small setups) so total stack RAM stays under **~400–600 MB** on a 1–2 GB RAM VPS.
  - Domain modules: `auth`, `inbox`, `links`, `automations`, `alerts`, `vault`, `ledger`, `tasks`, `calendar`, `goals`, `habits`, `focus`, `knowledge`, `health`, `career`, `comms`, `contacts`, `reviews`, `sync`.
  - **Shared Email / IMAP Ingestion Service:** Single background worker polling Gmail/IMAP App-Password (or receiving custom-domain inbound webhooks) that feeds both **INR Finance** (transaction email parsing) and **Email Tracker** (reply detection & follow-up resolution).
  - Exposes REST/JSON APIs (`/api/v1/auth`, `/api/v1/sync/push`, `/api/v1/sync/pull`, `/api/v1/ingest/...`, `/api/v1/mail/...`).
- **Storage & Deployment:**
  - Single relational database + local filesystem volume (or optional S3-compatible MinIO/R2) for encrypted Vault attachments, personal documents, journal media, and PDF statements.
  - Packaged as a 2-container `docker-compose.yml` (`spine-server` + `postgres`) + optional Caddy reverse proxy for automatic HTTPS.
- **Desktop & Browser Surfaces (`SPINE-2.0` / `SPINE-2.1`):**
  - Tauri desktop app shares the local-first sync model and runs a companion **Desktop Allowlist / NSFW Blocker** (local DNS/hosts + process/app guard) synced with mobile rules.
  - Browser extensions & standalone hardened browser connect to the local Vault/Knowledge/Job services.

## 2. Locked-In Tech Stack

- **Monorepo & Shared Core:** `pnpm` workspaces + **Turborepo** (`packages/core` sharing TypeScript types, Drizzle schemas, Zod validators, offline sync engine, double-entry paise math, automation rule evaluator, and finance/email parsers across all surfaces).
- **Mobile Client (`SPINE-0.1.x`–`1.3.x`):** **React Native (Expo Prebuild / Dev Client)** + **TypeScript**, local **SQLite (`WAL` + `FTS5`)** via `op-sqlite` + **Drizzle ORM**, **Zustand**, **NativeWind** (Tailwind CSS), and **Expo Router**.
- **Native Mobile OS Bridges (`SPINE-1.1.x`–`1.3.x`, via Expo Modules API):**
  - *Android (Kotlin):* `AccessibilityService`, `UsageStatsManager`, `SYSTEM_ALERT_WINDOW`, `VpnService`, `DevicePolicyManager`, `AutofillService`, `NotificationListenerService` + SMS Receiver, and Jetpack Glance Widgets.
  - *iOS (Swift):* `FamilyControls` + `ManagedSettings` + `DeviceActivity`, `ASCredentialProviderViewController`, `NEPacketTunnelProvider`, `ActivityKit`, `WidgetKit`, and `AppIntents`.
- **Backend Modular Monolith (`SPINE-0.1.x`–`1.0.x`):** **TypeScript** running on **Bun** (or **Node 22**) with **Hono** + **Drizzle ORM** (~60–120 MB RAM), **PostgreSQL 16** (tuned for low RAM ~128–256 MB) or optional **SQLite (`WAL`)** mode; `imapflow` for Gmail/IMAP polling; `pdftotext` (`poppler`) / `pdf-parse` for PDF statements; local Docker volume (with optional S3-compatible MinIO/R2 adapter) for encrypted blobs.
- **Cryptography & Security:** **Argon2id** (KDF & password hashing), **AES-256-GCM** (envelope encryption with AAD), RFC 6238 **TOTP**, **WebAuthn / FIDO2**, **UUIDv7**, **SHA-256** dedupe, **HIBP k-anonymity**, and **zstd + AES-256-GCM** (`.spinebackup`).
- **Web, Desktop & Extensions (`SPINE-2.0.x`–`2.2.x`):** **React + Vite + TypeScript + Tailwind CSS** + **SQLite-WASM (`wa-sqlite` + OPFS)** (Web); **Tauri v2** (Rust shell + shared React frontend + native SQLite + OS keychain + local DNS/process blocker); **WXT** + React + TypeScript (Manifest V3 extensions for Chrome, Brave, Firefox, Safari); **GeckoView** (Android) / **WebKit** (iOS) for Standalone Hardened Browser.
- **DevOps, Datasets & Testing:** **Docker + Docker Compose** (`spine-server` + `postgres`) + **Caddy** (automatic HTTPS); bundled offline datasets (`free-exercise-db`, **IFCT 2017 + USDA**); **Vitest**, **Playwright**, **Maestro**, and **Biome / ESLint**.
- **Deferred (`SPINE-3.x`):** OpenAI-compatible AI SDK (BYOK + local **Ollama**) + `sqlite-vec` (`3.0.x`); Android **Health Connect** / Apple **HealthKit** & Jetpack Compose for Wear OS / SwiftUI for watchOS (`3.2.x`).

## 3. Internal Automation & Linking Architecture
- **Universal Entity Graph (`entity_links`):** Every module entity uses UUIDv7 IDs and can link to any other entity via typed or untyped edges (`source_type`, `source_id`, `target_type`, `target_id`, `relation`).
- **Event-Driven Local Automation Engine:**
  1. Local domain writes emit internal events (e.g., `ledger.tx_created`, `job.stage_changed`, `habit.cutoff_missed`, `vault.item_expiring`).
  2. `automation_rules` evaluates `trigger_event` + `condition_json` on-device (works 100% offline).
  3. Matching rules execute `action_json` (create Task, create Calendar block, create Knowledge Base note, fire `blocking_alert`, update Goal metric) inside the same local transaction/outbox pipeline.
  4. *(External webhooks/connectors are deferred to post-v1.)*

## 4. Offline Sync Protocol
1. **Local Write:** Client writes entity row + `local_sync_outbox` row (`mutation_id`, `entity_type`, `entity_id`, `op`, `payload_json`, `base_version`) inside one SQLite transaction.
2. **Push (`POST /api/v1/sync/push`):** Client sends batched outbox mutations. Server checks `processed_mutations(mutation_id)` for idempotency, validates `base_version == current_version` (or applies deterministic field merge), increments `version`, and assigns a monotonic `server_seq`.
3. **Pull (`GET /api/v1/sync/pull?after_seq=N`):** Server returns all rows with `server_seq > N` (including tombstones `deleted_at_ms != null`). Client upserts into SQLite and advances `last_pulled_seq`.

## 5. Data Views, Search, Sort & Filter Standard (`tablecn`)
- Every record list and table across Spine (Web, Desktop, and Mobile) must support advanced searching, multi-facet filtering, and sorting modeled on **tablecn.com**:
- **Web / Desktop:** Full `tablecn`-style data table with instant search, faceted multi-select filter popovers, column sort toggles, removable active filter chips, and clear-all reset, built with **shadcn/ui + tablecn** (shared by both Web and Tauri Desktop).
- **Mobile:** Lightweight custom React Native UI kit (`apps/mobile/src/components/ui/`, sharing monochrome tokens from `packages/ui/src/tokens`, with optional AniUI primitives when native Prebuild begins in `SPINE-1.1.x`) featuring the thumb-friendly **`DataToolbar`** pattern — a compact single-line search bar paired with Filter/Sort controls, anchored floating `Select`/`MultiSelect` dropdowns, horizontal removable active filter chips, and a Filter & Sort bottom-sheet modal.
  - **Backend / Local Store:** Powered by SQLite `FTS5` for search and deterministic multi-facet + sort queries in `@spine/core` services.

## 6. Token-Efficient Verification Policy
- Implement each module completely before running full unit/integration test suites, linters, and browser/app UI tests.
- Keep agent logs concise—report changed files, pass/fail summaries, and actionable errors without line-by-line step chatter.
