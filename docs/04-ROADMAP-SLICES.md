# Spine — Release Milestones & Granular Versioning Roadmap

## Versioning Convention (`SPINE-MAJOR.MINOR.PATCH` / Lockstep SemVer `vMAJOR.MINOR.PATCH`)
- All workspace packages (`package.json`), `SPINE_VERSION`, mobile manifests (`app.json`, `build.gradle`, `Info.plist`), native modules, and landing copy are bumped in lockstep via `./scripts/bump-version.sh <major.minor.patch> [buildNumber]` and tagged on GitHub as `v<major.minor.patch>`.
- **`0.x.y`** — Pre-v1 vertical build-out (`0.1.0`–`0.9.2`, one minor series per module cluster, one patch per independently shippable & verifiable slice)
- **`1.0.x`–`1.3.x`** — Self-hosted v1 mobile release, Autofill/Share hooks, Widgets/Live Timers & Deep OS Blocking Enforcement
- **`2.0.x`–`2.2.x`** — Web App, Tauri Desktop Suite + Desktop Blocker, Browser Extensions & Standalone Hardened Browser
- **`3.0.x`–`3.2.x`** — Deferred future expansion: AI Copilot & Intelligence Layer, External Webhooks/Connectors & Wearables

---

## `SPINE-0.1.x` — Core Foundation, Auth, Sync & OS Backbone
- [x] **`SPINE-0.1.0`:** Repo skeleton, workspace setup, `Makefile`, low-RAM `docker-compose.yml` (`spine-server` + `postgres` + optional Caddy), CI lint/test harness.
- [x] **`SPINE-0.1.1`:** Local SQLite (`WAL` + `FTS5`) engine, schema migrations, common sync columns (UUIDv7, tombstones), and `local_sync_outbox`.
- [x] **`SPINE-0.1.2`:** Offline Sync Protocol (`/api/v1/sync/push` idempotent batching + optimistic `base_version`, `/api/v1/sync/pull?after_seq=N` cursor delta sync).
- [x] **`SPINE-0.1.3`:** Dual-Layer Auth (Account email/password Argon2id + TOTP + 8 single-use backup codes) & Zero-Knowledge Key Hierarchy (Vault Master Password, DEK wrapping, 24-word Recovery Key, biometric unlock).
- [x] **`SPINE-0.1.4`:** Universal Inbox (text and link capture + 1-tap triage) & Unified "Today" Command Center shell. Photo/voice capture is deferred.
- [x] **`SPINE-0.1.5`:** Universal Linking (`entity_links` graph) & Internal Automation Engine (`automation_rules` Trigger → Condition → Action + `automation_runs`).
- [x] **`SPINE-0.1.6`:** Blocking Alerts & Enforced Action Gate core (non-dismissible in-app full-screen gate, severity tiers, snooze caps, high-friction emergency override, verified completion). OS-level enforcement is `SPINE-1.3.x`.

## `SPINE-0.2.x` — Vault (Passwords, Secrets & Personal Documents)
- [x] **`SPINE-0.2.0`:** Client-side Argon2id + AES-256-GCM Vault engine, Vaults/Tags/Favorites, auto-lock, anti-screenshot, clipboard auto-clear (15–30s).
- [x] **`SPINE-0.2.1`:** Core Vault Item CRUD: Logins (multi-URL, app IDs), Payment Cards, Bank Accounts (IFSC/UPI), Autofill Identities, Secure Notes, Recovery Codes, Wi-Fi QR.
- [x] **`SPINE-0.2.2`:** Built-in TOTP 2FA Authenticator (QR/`otpauth://`, 30s rotating codes, auto-copy TOTP) & Passkeys (WebAuthn/FIDO2) storage. *Native passkey autofill & OS credential provider deferred to `SPINE-1.x` (requires native projects & device validation).*
- [x] **`SPINE-0.2.3`:** Developer Secrets (SSH keys, API keys, `.env` bundles, DB creds, licenses), Password History versioning, and Encrypted File Attachments (chunked AES-256-GCM, 1 MiB chunks, integrity verification).
- [x] **`SPINE-0.2.4`:** Personal Documents & Expiry Tracking (Aadhaar, PAN, Passport, DL, resumes, tax docs, insurance, warranties; quick-copy metadata & expiry alerts). *Expiry checks integrated into Watchtower; dedicated document UI deferred.*
- [x] **`SPINE-0.2.5`:** Watchtower & Vault Health (0–100 score, weekly/monthly audits: weak/reused/stale/HIBP k-anonymity/missing-2FA/insecure HTTP/expiring docs & cards, email breach checks).
- [x] **`SPINE-0.2.6`:** Smart Password/Passphrase Generator, Scheduled Password Rotation (guided flow + history archive), Travel Mode, Emergency Kit PDF, and 1-click Import (1Password/Dashlane/Bitwarden/Browsers). *Native OS autofill deferred to `SPINE-1.x` (requires native projects & device validation).* ***Not built:** Masked Email aliases — no alias provider or generation code exists in the repo. Deferred as an open item; it requires choosing an alias-email provider (an external service or a domain the user controls).*

## `SPINE-0.3.x` — INR Double-Entry Finance Tracker
- [x] **`SPINE-0.3.0`:** Double-entry integer paise (`INR`) ledger engine & Accounts CRUD (Bank, UPI, **Cash in Hand**, Credit Cards, Loans, Income/Expense/Equity) + Transfers & Multi-Splits.
- [x] **`SPINE-0.3.1`:** Primary Finance Email Ingestion (inbound webhook `/api/v1/finance/inbound-email` + parser) & SHA-256 deduplication. Background Google OAuth2 Gmail polling worker (`gmail_connections` + `GmailFinanceWorker`) implemented; optional IMAP fallback deferred to `SPINE-1.x`.
- [x] **`SPINE-0.3.2`:** On-Device & CSV Ingestion: Bank/UPI alert parser (HDFC, Canara, SBI, ICICI, GPay/UPI), `/api/v1/finance/ingest` hook, CSV statement importer, and server-side PDF statement parser (`/api/v1/finance/import-pdf`) *(no SMS/notification listening; deferred to `SPINE-1.x`)*.
- [x] **`SPINE-0.3.3`:** Rule-Based Auto-Categorization, merchant normalization, and fast untriaged (`PENDING`) transaction inbox.
- [x] **`SPINE-0.3.4`:** Monthly Category Budgets, rollover toggle, and live **Daily Safe-to-Spend** engine.
- [x] **`SPINE-0.3.5`:** Credit Card Tracker (statement cycle, due date, billed/unbilled, utilization %, due-date Blocking Alerts) & EMIs/Loans Tracker (principal, EMI, remaining tenure, payment calendar).
- [x] **`SPINE-0.3.6`:** Subscriptions/Recurring Bills, IOUs/Split Expenses (`finance_iou`), cashflow/category breakdown charts, and Finance → Blocking Alert / Automation triggers. *Contact linking & Goal progress sync activate when Contacts (`SPINE-0.8.x`) and Goals (`SPINE-0.5.4`) are built.*

## `SPINE-0.4.x` — Habits, Focus & Digital Wellbeing
- [x] **`SPINE-0.4.0`:** Habit Engine (Daily, X/week, Weekdays, Quit/Avoid with relapse/trigger logs, binary & measurable targets, grace days, GitHub heatmaps, Morning/Afternoon/Evening routines).
- [x] **`SPINE-0.4.1`:** Habit Insights, 52-Week Heatmaps, Backfill & Check-In History (7-day backfill date strip, 365-day heatmap with month/weekday axes, explicit Skip/Grace day with notes, check-in history removal, weekly Mon–Sun dots, and Insights tab).
- [x] **`SPINE-0.4.2`:** Deep-Work Focus Timer & Time Tracking (Pomodoro/custom/stopwatch, habit auto-complete hook, strict focus lock).
- [x] **`SPINE-0.4.3`:** Allowlist (Default-Deny) App Blocker + Weekly/Daily Grace Allowance + optional Earn-to-Unlock tied to Habits. *(OS-level enforcement is `SPINE-1.3.x`.)*
- [x] **`SPINE-0.4.4`:** Screen Time & Reels/Shorts Counter/Blocker + System-Wide NSFW DNS & Keyword/Input Blocker + Anti-Tamper Lock (Regain-inspired UI). *(OS-level enforcement is `SPINE-1.3.x`.)*

## `SPINE-0.5.x` — Tasks, Projects, Calendar & Goals
- [x] **`SPINE-0.5.0`:** Tasks CRUD (Markdown, P1–P4, subtasks, flexible recurrence, Blocking Task flag) & Todoist-style NLP quick-add.
- [x] **`SPINE-0.5.1`:** Projects (List & Kanban Board views, `% complete` rollup, dependencies), Smart Filters (Today/Upcoming/Inbox), reusable templates, and overdue rollover/triage.
- [x] **`SPINE-0.5.2`:** Offline-First Calendar & Two-Way Google Calendar Sync (Day/3-Day/Week/Month/Agenda views, recurring events, Blocking Alert reminders, incremental `syncToken` two-way sync via self-hosted Google OAuth2).
- [x] **`SPINE-0.5.3`:** Native Time-Blocking (drag Tasks onto Calendar), toggleable module overlays (deadlines, EMI/CC due dates, Habits, Interviews), Day/Routine templates, and `.ics` Event Sharing & Import.
- [x] **`SPINE-0.5.4`:** Goals & Milestones (Milestone, Numeric/Metric, Habit-linked modes; auto-updated cross-module progress; pace indicator; "Why" & Anti-Goals).

## `SPINE-0.6.x` — Knowledge Base & Daily Journal
- [x] **`SPINE-0.6.0`:** Nested Folders tree, `#tags`, pinned hubs/MOCs, customizable status pipeline, and Rich Markdown Editor (toggles, callouts, code, tables, LaTeX, Mermaid).
- [x] **`SPINE-0.6.1`:** `[[Bi-directional wiki-links]]`, backlinks panel, unlinked mentions detection, embeds/transclusion (`![[Note#Section]]`), and offline SQLite FTS5 search.
- [x] **`SPINE-0.6.2`:** Note Properties (frontmatter), filtered List/Table/Card/Board views, orphan/inbox triage, local connection graph, version history snapshots, and `.md` import/export.
- [x] **`SPINE-0.6.3`:** Bookmarks & Reading Queue (1-tap share-sheet capture, offline reader snapshot, reading status, progressive summarization/highlights, spaced resurfacing, optional inline flashcards).
- [x] **`SPINE-0.6.4`:** Built-in Daily Journal (date-anchored `YYYY-MM-DD` notes, calendar picker, Morning/Evening/Weekly templates, mood/energy `1–5`, per-entry/journal-wide AES-256-GCM encryption, photo/voice attachments, nightly Blocking Alert).

## `SPINE-0.7.x` — Health & Fitness
- [x] **`SPINE-0.7.0`:** Offline exercise library + custom exercises, workout split templates, live set/rep/weight/RPE logging, PR detection, auto-start rest timer with haptics, and overload charts. *(Ships **24 curated exercises** in `packages/core/src/health/seed-data.ts` plus user-defined custom exercises. The originally planned third-party `free-exercise-db` (~800 exercises) is **not integrated** — adding it is an open item.)*
- [x] **`SPINE-0.7.1`:** Nutrition Tracker: daily calorie/macro targets, offline food lookup, 1-tap **My Meals** & custom foods (no barcode scanner). *(Ships **22 curated foods** plus custom foods. The originally planned **IFCT (Indian) and USDA food databases are not integrated** — neither dataset is present in the repo. Adding them is an open item.)*
- [x] **`SPINE-0.7.2`:** Smart Hydration Tracker & Interval Reminders (`+250 ml`/`+500 ml` notification quick-log + 3-hour `0 ml` Blocking Alert escalation).
- [x] **`SPINE-0.7.3`:** Sleep Log & `0–100` Sleep Quality Score (duration + consistency + 1-tap morning check-in + bedtime Blocking Alert), Body Metrics (weight 7-day moving average, measurements, encrypted progress photos), and Supplements/Medications checklist.

## `SPINE-0.8.x` — Job Tracker, Email Tracker, Personal CRM & Reviews
- [x] **`SPINE-0.8.0`:** Lean Job Application CRM (Kanban/List pipeline, role/CTC/URL, offline JD snapshot, linked Vault resume, interview round logs, funnel analytics).
- [x] **`SPINE-0.8.1`:** Email Tracker & Follow-Ups: manual outreach logging with "No reply in N days" auto-nudges and templates. ***Not built:** shared Gmail/IMAP App-Password sync and custom-domain SMTP/pixel/click tracking — no IMAP, SMTP, or tracking code exists in the repo. Deferred as an open item; Gmail sync is already available for Finance via the server (`apps/server/src/modules/finance/gmail-service.ts`) and could be reused here once an alias/shared-mailbox design is chosen.*
- [x] **`SPINE-0.8.2`:** Lightweight Personal CRM / Contacts (directory, interaction logs, "keep in touch" nudges, birthday calendar events, cross-module links to IOUs/Jobs/Email/Notes).
- [x] **`SPINE-0.8.3`:** Reviews & Analytics (auto-generated Weekly/Monthly/Yearly scorecards across all modules, saved into Knowledge Base → Journal, optional Sunday evening Blocking Alert).

## `SPINE-0.9.x` — Pre-Release Hardening, Backup & Full QA
- [x] **`SPINE-0.9.x` (Companion):** Upgraded floating **Bottom Dock** (animated sliding active pill, non-private live status badges, pinned module reordering, 2×2 Quick Jump bento grid), decoupled **Remote Mac** Sessions Hub + full-screen Chat (`/modules/mac-pilot` with auto-titled global threads, date-grouped sessions, and clean Monitor), Calendar direct entity navigation, and **Theme Studio** (6 open-source themes + unified Settings).
- [x] **`SPINE-0.9.0`:** `.spinebackup` full encrypted local + server export/restore archive & disaster-recovery drill.
- [x] **`SPINE-0.9.1`:** Performance & low-RAM VPS profiling (< 600 MB target), offline conflict-resolution stress tests, and security/crypto audit.
- [x] **`SPINE-0.9.2`:** Full end-to-end module test suites, linter/typecheck pass, and mobile UI/UX verification across iOS & Android.

## `SPINE-1.0.x` — Self-Hostable v1 Mobile Release & Deployment Hardening
- [x] **`SPINE-1.0.0`:** Production mobile app (Android APK + iOS Simulator/build), hardened 2-container `docker-compose.yml` (`spine-server` + `postgres` + optional Caddy HTTPS), one-command macOS (`brew`) / Linux (`apt`) bootstrap CLI with terminal QR server pairing (`{ serverUrl, setupToken }`), and 60-second Local-Only + `TourProvider` onboarding. *(Bootstrap CLI `scripts/spine-bootstrap.sh` & hardened Dockerfile ready; native store-signed APK/IPA build runs via EAS/Xcode on release.)*
- [x] **`SPINE-1.0.1`:** Automated nightly server DB snapshots, scheduled `.spinebackup` exports, and one-command VPS restore verification. *(Implemented via `scripts/spine-backup-db.sh` & `make backup-db`.)*
- [x] **`SPINE-1.0.2`:** Post-launch sync edge-case polish, offline queue diagnostics screen, and low-RAM memory watchdog/telemetry.

## `SPINE-1.1.x` — Mobile System Autofill & Share/Capture Hooks
- [x] **`SPINE-1.1.0`:** Android Autofill Service (`SpineAutofillService`, logins, cards, identities, sensitive TOTP auto-copy with 30s clear, strict anti-phishing package/domain matching via `@spine/core` & `AutofillMemoryStore`). *(Passkey credential provider UI remains deferred to native passkey work.)*
- [x] **`SPINE-1.1.1`:** iOS AutoFill Credential Provider (`SpineSystemHooksModule.swift` domain-only `ASCredentialIdentityStore` identity registration; Xcode Credential Provider Extension target & App Group signing require Apple Developer provisioning).
- [x] **`SPINE-1.1.2`:** OS Share Sheet & Text-Selection Actions (`SpineShareReceiverActivity` handling `ACTION_SEND` text/image & `ACTION_PROCESS_TEXT` → `spine://share-capture` into Universal Inbox, Knowledge Base, or Tasks).
- [x] **`SPINE-1.1.3`:** Android Quick Settings Tiles (`SpineFocusTileService`, `SpineWaterTileService`, `SpineCaptureTileService`, `SpineExpenseTileService` → `spine://quick-action`). *(iOS Action Button / App Intents require Xcode extension signing.)*

## `SPINE-1.2.x` — Home/Lock Screen Widgets & Live Timers
- [x] **`SPINE-1.2.0`:** Today Command & Habits Progress Ring Widgets (`TodayHabitsWidgetProvider` with 1-tap `habit-checkin` deep link + `buildWidgetSnapshot` / `SpineWidgetsModule`).
- [x] **`SPINE-1.2.1`:** Hydration & Macros + Finance Daily Safe-to-Spend Widget (`HydrationFinanceWidgetProvider` with `+250 ml` quick-log action and non-private budget status label).
- [x] **`SPINE-1.2.2`:** Focus & Weekly Grace Allowance Widget (`FocusGraceWidgetProvider`) + Quick Capture Home/Lock-Screen Widget (`QuickCaptureWidgetProvider`). *(iOS WidgetKit extension target signing requires Apple Developer provisioning.)*
- [x] **`SPINE-1.2.3`:** Live Timers — Android Ongoing Notifications & Live Updates (`SpineLiveSurfaceModule` for `HARD_BLOCK`, `FOCUS`, and `GYM_REST` countdown with `"Skip Rest"` action) + iOS `ActivityKit` bridge. *(iOS Live Activity widget extension signing requires Apple Developer provisioning.)*

## `SPINE-1.3.x` — Deep OS-Level Blocking & Anti-Tamper Enforcement
- [x] **`SPINE-1.3.0`:** Android Accessibility + Overlay + UsageStats full Allowlist App Blocker & Blocking Alerts hard-lock (`SpineBlockerAccessibilityService`, `SpineBlockingOverlayActivity`, `BlockerPolicyStore` with untouchable Safety Whitelist, and `FocusScreen` OS Enforcement card).
- [x] **`SPINE-1.3.1`:** Android Reels/Shorts UI view-detection blocker & counter (`reel_recycler` / `clips_viewer_view_pager` / `shorts_player`) + real-time NSFW keyword/input blocker (`TYPE_VIEW_TEXT_CHANGED`).
- [x] **`SPINE-1.3.2`:** On-device Local VPN/DNS adult domain filter (`SpineDnsVpnService`) & Android Device Admin anti-tamper cooldown lock (`SpineDeviceAdminReceiver` + Settings tamper guard).
- [x] **`SPINE-1.3.3`:** iOS Screen Time / FamilyControls bridge (`SpineBlockerModule.swift` `FamilyControls` / `AuthorizationCenter` scaffolding; Xcode FamilyControls distribution entitlement requires Apple Developer approval).

## `SPINE-2.0.x` — Responsive Web App
- **`SPINE-2.0.0`:** Web client shell with offline-first IndexedDB / SQLite-WASM local store, delta sync, and client-side WebCrypto/WASM Argon2id + AES-256-GCM Vault unlock. *(Partial: IndexedDB `SpineWebStore` + outbox delta sync + Editorial Monochrome shell implemented in `apps/web/`; WebCrypto/WASM Vault unlock pending.)*
- **`SPINE-2.0.1`:** Web UI for Platform Core (Today Dashboard, Universal Inbox, Automation Builder), Vault, and INR Finance Tracker. *(Partial: Today, Quick Capture, Integer-Paise INR Finance, and Settings implemented; Automation Builder & Vault UI pending.)*
- **`SPINE-2.0.2`:** Web UI for Tasks/Projects (full Kanban), Standalone Calendar (drag-and-drop time-blocking), Goals, Habits & Reset Arcs. *(Partial: Tasks, Habits, and Focus timer implemented; Kanban, Calendar, and Goals pending.)*
- **`SPINE-2.0.3`:** Web UI for Knowledge Base & Daily Journal, Health & Fitness, Job CRM, Email Tracker, Personal CRM, and Reviews & Analytics. *(Partial: Split-pane Knowledge Notes editor implemented; remaining modules pending.)*

## `SPINE-2.1.x` — Desktop App (Tauri) & Desktop Power Tools
- **`SPINE-2.1.0`:** Tauri desktop wrapper (macOS / Windows / Linux) with native SQLite, system tray icon, and OS keychain biometric unlock.
- **`SPINE-2.1.1`:** Global Quick-Capture Launcher (`Cmd/Ctrl + Space`) & keyboard-first command palette across all modules.
- **`SPINE-2.1.2`:** Multi-pane split Knowledge Base editor, full interactive Backlink Graph visualization, and local `.md` folder sync.
- **`SPINE-2.1.3`:** Bulk PDF & CSV Bank/Card Statement drag-and-drop importer with side-by-side reconciliation view.
- **`SPINE-2.1.4`:** Synced Desktop Allowlist & NSFW Blocker (local DNS/hosts filter + distracting app/process guard synced with mobile Weekly Grace rules).

## `SPINE-2.2.x` — Browser Extensions & Standalone Hardened Browser
- **`SPINE-2.2.0`:** Chrome / Brave / Firefox / Safari Extension core: Vault Autofill, auto-copy TOTP, autosave/auto-update prompts, and strict anti-phishing domain matching.
- **`SPINE-2.2.1`:** Extension Web Clipper (1-click clip articles/highlights into Knowledge Base) & Job Clipper (1-click clip JD/company/URL into Job CRM).
- **`SPINE-2.2.2`:** Extension Distraction, Reels/Shorts & NSFW Site/Keyword Blocker synced with Spine Focus & Allowlist rules.
- **`SPINE-2.2.3`:** Standalone Hardened Browser Shell with built-in NSFW/keyword input blocking and native Vault autofill.

## `SPINE-3.0.x` — Opt-In AI Copilot & Intelligence Layer (BYOK / Local Ollama)
- **`SPINE-3.0.0`:** Provider-agnostic AI Gateway (BYOK: Gemini / OpenAI / Anthropic / OpenRouter + local Ollama/llama.cpp), per-module permission toggles, and hard Zero-Knowledge Firewall (Vault & encrypted notes strictly off-limits). *(Partial: `SpineAiGateway`, Zod schemas, per-module allow-list, and fail-closed `assertZeroKnowledgeSafe` implemented in `@spine/core` & `@spine/types`; mobile/web Settings UI pending.)*
- **`SPINE-3.0.1`:** Natural-Language Multi-Action Capture, Voice-to-Structured-Data, and Universal Inbox Auto-Triage.
- **`SPINE-3.0.2`:** Second Brain RAG Chat (citations to Knowledge Base notes), semantic search, auto-summarize/TL;DR, auto-tagging/`[[wiki-link]]` suggestions, and flashcard generation.
- **`SPINE-3.0.3`:** Smart Fallback Parsers — Natural-language/photo meal calorie & macro logging (Health) + unmatched bank email parser that auto-generates offline regex rules (Finance).
- **`SPINE-3.0.4`:** Plain-English Automation Rule Compiler (compiles English prompts into offline `automation_rules`), Auto Time-Blocking planner, and Smart Goal/Project breakdown.
- **`SPINE-3.0.5`:** Weekly/Monthly Cross-Domain Correlation Coach (sleep ↔ discipline ↔ focus ↔ spending ↔ mood), Relapse/Distraction pattern analysis, and Job/Email drafting helpers.

## `SPINE-3.1.x` — External Webhooks & Third-Party Connectors
- **`SPINE-3.1.0`:** Inbound & Outbound Webhook Engine (authenticated signed webhooks triggering `automation_rules`).
- **`SPINE-3.1.1`:** Optional External Connectors (Telegram/Discord bot notifications & capture, GitHub issues/PRs sync, RSS feed ingestion into Knowledge Base).

## `SPINE-3.2.x` — Wearables Ecosystem
- **`SPINE-3.2.0`:** Tier 1 Wearable Bridge — Android Health Connect & Apple HealthKit on-device sync (steps, sleep stages/duration, heart rate, cardio workouts) + rich wrist notification actions.
- **`SPINE-3.2.1`:** Tier 2 Native Watch Companion App (Wear OS / watchOS) — Watch face tiles/complications, 1-tap `+250 ml` water & habit check-off, and voice capture to Universal Inbox.
- **`SPINE-3.2.2`:** Watch Gym Mode (phone-free set/rep logging + wrist haptic rest timer), Focus Timer controls, and opt-in PIN-protected Vault TOTP 2FA on wrist.
