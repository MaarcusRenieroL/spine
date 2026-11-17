# Spine — System Architecture

This document describes what is actually implemented in the repository. Product
ambitions live in [01-PRD.md](./01-PRD.md); anything not listed here is not built
yet, regardless of what the PRD says.

## 1. Current Topology

```
apps/
  server/     Hono API on Node 24 (SQLite or PostgreSQL)
  mobile/     Expo SDK 52 + React Native 0.76 + Expo Router
  web/        React 18 + Vite (early shell)
  landing/    Marketing / self-host landing site
  mac-daemon/ Standalone Remote Mac companion daemon (Node 24, port 8787)
packages/
  types/    Zod schemas, entity specs, sync + auth contracts
  crypto/   Argon2id KDF, AES-256-GCM envelope encryption, TOTP
  core/     Local SQLite store, migrations, sync engine, domain services
  db/       Server adapters: node:sqlite and PostgreSQL
  api-client/ Typed client shared by mobile and web
  ui/       Design tokens and primitives
```

`apps/mobile/modules/` houses 4 local Expo native modules (`spine-live-surface`,
`spine-system-hooks`, `spine-widgets`, `spine-blocker`) providing Android
Autofill, Share Sheet, Quick Settings Tiles, App Widgets, Live Surface
notifications, and Accessibility/UsageStats/VPN/Device Admin OS enforcement,
with Swift bridges for iOS. There is no Rust/Tauri app or browser extension in
this tree (`SPINE-2.x`).

## 2. Stack (as of `SPINE-0.1.x`)

| Layer | Implementation |
| --- | --- |
| Package manager | pnpm workspaces + Turborepo |
| Runtime | Node.js **24** (pinned in `Dockerfile`, `engines`, CI, `.node-version`) |
| API | Hono (`@hono/node-server`), Zod validation, `jose` JWTs |
| Server DB | SQLite via built-in `node:sqlite` (default) or PostgreSQL 16 via `pg` |
| Mobile | Expo SDK 52, React Native 0.76, Expo Router 4, Zustand |
| Mobile storage | `expo-sqlite` with WAL + FTS5 |
| Web | React 18 + Vite |
| Crypto | `@noble/hashes` Argon2id, WebCrypto AES-256-GCM, RFC 6238 TOTP |
| Lint/test | Biome, Vitest, Playwright |

`drizzle-orm` is **not** used. Schema changes are plain SQL migrations in
`packages/core/src/sqlite/migrations.ts`, `packages/db/src/sqlite/client.ts` and
`packages/db/src/pg/client.ts`, plus generated entity tables (see §4).

## 3. Authentication & Key Hierarchy

Two independent layers:

1. **Account login** — email + password hashed with Argon2id, optional TOTP,
   eight single-use backup codes (also Argon2id-hashed since the hardening
   pass). Sessions are JWT access tokens plus rotating refresh tokens stored as
   SHA-256 hashes.
2. **Vault** — the Vault Master Password derives a 256-bit DEK with Argon2id
   (64 MiB / t=3 / p=1). The DEK is wrapped for the master password and for a
   24-word recovery key. The server only ever stores an opaque bundle.

On mobile the wrapped DEK is kept in SecureStore behind
`requireAuthentication` (Face ID / Touch ID). The OS prompt is the gate; the
app does not fake it with a JS check. A background transition locks the vault.

Production startup refuses to boot without `SPINE_PASSWORD_PEPPER`, a non-dev
JWT secret of at least 32 characters, and a non-dev master key.

## 4. Entity Registry

`packages/types/src/entity-specs.ts` is the single source of truth for syncable
entities. Each `EntitySpec` declares the table name, Zod payload schema, domain
columns and search projection. From it the packages derive:

- local and server sync registries (`validatePayload`, `rowToPayload`, search doc)
- SQLite and PostgreSQL `CREATE TABLE` / index DDL
- payload ⇄ column conversion (booleans as `0/1`, timestamps as numbers)

Adding a module means adding its name to `entity-types.ts` and one spec object;
the local DB, server DB, sync registry and payload validation follow
automatically. All `SPINE-0.1.x`–`0.9.x` v1 domain entities are registered here
(see [03-SCHEMA-AND-SYNC.md](./03-SCHEMA-AND-SYNC.md#entities) for the full
table list).

## 5. Offline Sync Protocol

**Local write.** A domain write updates the entity row and appends a
`local_sync_outbox` row in the same SQLite transaction. Outbox rows carry the
client mutation id, op, payload, `base_version`, and — when available — the
`base_payload_json` snapshot used for three-way merges.

**Push** (`POST /api/v1/sync/push`). The server:

1. returns `DUPLICATE` for a mutation id already in `processed_mutations`
2. validates the payload through the entity spec
3. applies a three-way field merge when `base_version` is stale and a
   `base_payload` exists (non-overlapping fields merge; true conflicts keep the
   server value and are reported in `field_conflicts`)
4. otherwise returns `CONFLICT` with `server_record`
5. assigns `version + 1` and a monotonic per-user `server_seq`

Deleting an entity that is already absent on the server is idempotent: with
`base_version > 0` it returns `APPLIED`.

**Pull** (`GET /api/v1/sync/pull?after_seq=N`). Returns rows ordered by
`server_seq`, tombstones included.

**Client reconciliation.** Applied results clear the outbox row and adopt the
server version/seq (and the merged record when present). Conflicts with a
server record replace the local row and are recorded in the local
`sync_conflicts` table for review. Rejections and unresolvable conflicts bump
`retry_count`; after `maxRetries` they move to the dead-letter queue
(`dead_lettered_at_ms`) instead of retrying forever.

**Cursor safety.** If a pulled record belongs to an entity with an unpushed
local mutation, the client defers it and caps `last_pulled_seq` at
`first_deferred_seq - 1`. The cursor never advances past a record that was
skipped, so no change is silently lost.

## 6. Blocking Alerts

`BlockingAlertService` enforces snooze caps and requires the emergency override
phrase plus a reason of at least 10 characters. Reads no longer write:
`getActiveBlockingAlert` reports an expired snooze as active, while
`reactivateExpiredSnoozes` persists the transition when the list loads.

Completion is verified, not trusted. If an alert references a
`required_entity_type` / `required_entity_id`, `COMPLETED` is only accepted when
that entity exists and is in a terminal state (`TRIAGED` inbox item, `DONE`
task, and so on). The same rule runs in `@spine/core` and in both server
adapters, so a hand-crafted sync mutation cannot dismiss the gate. Alerts
without a linked entity remain attestation-based.

This is an **in-app** gate. OS-level overlays, Accessibility Services, Screen
Time and DNS blocking are explicitly deferred to `SPINE-1.3.x`.

## 7. HTTP Surface

- `GET /health`
- `GET /api/v1/auth/status`
- `POST /api/v1/auth/sign-up`, `sign-in`, `sign-out`
- `POST /api/v1/auth/2fa/*`, `forgot-password/*`, `reset-password`
- `GET /api/v1/auth/session`, `POST /api/v1/auth/refresh`
- `GET/PATCH /api/v1/auth/settings`
- `GET/POST/DELETE /api/v1/auth/sessions`
- `GET/PUT /api/v1/auth/vault-keys`
- `POST /api/v1/sync/push`, `GET /api/v1/sync/pull`

CORS is deny-by-default and only allows origins listed in
`SPINE_CORS_ORIGINS`. Responses carry Hono's secure headers and request bodies
are capped at 1 MiB. The rate limiter uses the socket address unless
`SPINE_TRUST_PROXY=1`, and prunes its buckets.

Every request logs one stdout line — timestamp, method, path (without the query
string, which can carry OAuth codes), status, duration, client address and user
agent — visible with `docker logs spine-server`; set `SPINE_REQUEST_LOG=0` to
silence it. Unknown routes answer JSON `{"error": ..., "code": "NOT_FOUND"}` and
unhandled errors answer `{"error": ..., "code": "INTERNAL_ERROR"}` after printing
the stack, so the app can display the reason instead of a bare red dot. Under
Docker Desktop for macOS the client address is the VM gateway
(`192.168.65.1`), so the user agent is what distinguishes the phone from the
container healthcheck. On the client, `checkConnection` reports the attempted
URL plus the transport error or HTTP status in the welcome-screen banner.

## 8. Deployment

`docker/docker-compose.yml` runs the server and web containers. PostgreSQL is
not part of this stack: the server joins the external `shared-dev-net` network
and connects to the shared `root-postgres` instance via `DATABASE_URL`. The
server adapter is selected from `DATABASE_URL`: set it for PostgreSQL, leave it
empty for the local SQLite file. The container follows the Node 24 pin.
Start compose with the repo-root env file:
`docker compose -f docker/docker-compose.yml --env-file .env up -d`.

### Local device loop

A JavaScript-only change does not need an APK rebuild. `pnpm --filter
@spine/mobile android` builds and installs a debug app once, and Metro then
hot-reloads every subsequent edit. Rebuild the release APK only for native
changes — `app.json`, config plugins, native modules, dependency upgrades:

```sh
./scripts/build-android-apk.sh          # writes releases/spine-v<version>-build<code>.apk
./scripts/install-android-apk.sh        # adb install -r of the newest APK, then launches it
```

`install-android-apk.sh --build` does both. Over wireless debugging set
`ADB_TARGET=<phone-ip>:<port>`; the phone's Tailscale address works.

### Releasing and update checks

APKs are not committed. Release artifacts live on GitHub Releases, which has
no size or bandwidth limit and costs nothing. `./scripts/publish-release.sh`
tags `v<version>-build<code>` and uploads the APK plus its checksum; the APK
filename is the version source of truth, so `spine-v<version>-build<code>.apk`
must not be renamed.

On launch and on every return to the foreground the app reads
`GET https://api.github.com/repos/MaarcusRenieroL/spine/releases/latest`
anonymously (the repo is public, so no token ships in the APK and nothing about
the device is sent). It compares `Application.nativeBuildVersion` with the build
in the asset name and shows a dismissible banner when a newer one exists; a
failed or rate-limited check renders nothing. `versionCode` must therefore be
bumped for an update to be offered — `versionName` can stay stable.

## 9. Testing

- `pnpm test` runs Vitest across packages.
- `packages/db/src/__tests__/pg.test.ts` runs only when
  `SPINE_TEST_DATABASE_URL` is set. CI starts a real PostgreSQL 16 service for
  it; locally you can point it at a disposable database.
- CI also runs `expo export` for iOS to catch Metro/Expo Router resolution
  errors that `tsc` cannot see.

## 10. Explicitly Not Built Yet

Desktop/Tauri (`SPINE-2.1.x`), Web full parity (`SPINE-2.0.x`), browser
extensions (`SPINE-2.2.x`), AI features (`SPINE-3.x`), and iOS signed app
extensions (Credential Provider, WidgetKit, ActivityKit, FamilyControls —
require Apple Developer provisioning/entitlements).

## 11. Remote Mac Companion Boundary

Spine mobile includes an optional **Remote Mac** module (`/modules/mac-pilot`)
that talks directly to the owner's standalone Mac daemon (`apps/mac-daemon/`,
port `8787`, backed by `DaemonStore` with optional `node:sqlite` WAL persistence
via `MAC_DAEMON_DB_PATH` defaulting to `~/.spine-mac-daemon/state.db` in
production) over LAN or
Tailscale via REST and WebSockets (`/api/v1/ws`). This boundary is strictly
isolated from Spine's core sync engine and zero-knowledge Vault:

- Spine's **DEK**, Vault items, encrypted journals, and `local_sync_outbox` are
  never transmitted to Remote Mac.
- No WebSocket connection is opened unless a daemon URL is explicitly saved in
  `expo-secure-store` (`mac_pilot_daemon_url`).
- Sensitive Mac files and critical daemon approval actions remain gated by
  device biometrics (`authenticateBiometric`).
