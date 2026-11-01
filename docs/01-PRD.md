# Spine — Product Requirements & Complete Feature List (`SPINE-0.1.0` to `SPINE-3.2.2`)

> **Status note:** this document is the product target. The implemented subset
> is documented in [02-ARCHITECTURE.md](./02-ARCHITECTURE.md) and
> [03-SCHEMA-AND-SYNC.md](./03-SCHEMA-AND-SYNC.md). OS-level enforcement,
> email ingestion, native hooks, desktop and web expansion are **not built**.

## 1. Product Vision

Spine is an open-source, self-hosted, offline-first, **extensible Personal Operating System**. It unifies a **top-tier Notion/Obsidian-style Second Brain**, a **native Zapier-style internal automation engine**, and **strict self-control & blocking enforcement** across **4 Platform Core modules and 13 Domain Modules** (17 modules total) in one private, mobile-first app backed by a lightweight single-user modular monolith (~400–600 MB RAM on a 1–2 GB RAM VPS).

> **Explicitly Deferred (Future / Post-v1):** External third-party webhooks/connectors and Wearables (Health Connect / HealthKit sync, Wear OS / watchOS companion app) are deferred until after the core platform is shipped.

---

## 2. Platform Core Modules (The OS Backbone)

### Module 1: Identity, Security & Offline Sync

- **Dual-Layer Authentication:** Separate account login (email + password + optional TOTP) and Zero-Knowledge Vault Master Password.
- **Biometric Unlock:** Face ID / Touch ID / Android Biometrics unlocking the hardware-backed Vault DEK.
- **Account & Vault Recovery:**
  - Offline 24-word / 32-char **Vault Recovery Key** (independently wraps DEK to recover from a forgotten Master Password).
  - 8 single-use **Account Backup Codes** for 2FA lockout recovery.
- **Local-First Offline Sync Engine:**
  - Full read/write offline capability across all modules via local SQLite (`WAL` mode).
  - Atomic mutation outbox (`local_sync_outbox`), cursor-based delta pull (`last_pulled_seq`), tombstone soft-deletes (`deleted_at_ms`), and idempotent retries (`mutation_id`).
  - Encrypted local + server backup export/restore archive (`.spinebackup`).

### Module 2: Unified Dashboard ("Today") & Universal Inbox

- **"Today" Command Center:** Single daily home screen aggregating today's time-blocked calendar, due tasks, active Reset Arc & habit quests, upcoming bills/EMIs/credit card due dates, due email follow-ups, and active blocking alerts.
- **Universal Inbox:** 2-second quick capture (text, link, photo, voice memo, OS share-sheet) with 1-tap triage to convert into a Task, Knowledge Base note/bookmark, Finance transaction, Journal entry, or Job lead.

### Module 3: Cross-Module Links & Internal Automation Engine

- **Universal Linking (`entity_links`):** Connect any entity to any other across modules (e.g., Task ↔ Project ↔ Goal ↔ Contact ↔ Note ↔ Email ↔ Calendar block ↔ Job Application).
- **Native Rule / Workflow Builder (Trigger → Condition → Action):**
  - _Finance:_ Bank/email alert parsed → create Ledger entry → if category budget > 80%/100%, fire a **Blocking Alert**.
  - _Career:_ Job stage moves to `Interview` → auto-create Calendar event + Knowledge Base prep note + Task checklist + Follow-up reminder.
  - _Comms:_ Email has no reply in N days → fire a **Blocking Alert** and/or create a follow-up Task.
  - _Discipline:_ Daily Reset Arc quest missed by cutoff time (e.g., 9:30 PM) → trigger **Blocking Alert** until completed.
  - _(External webhooks/connectors deferred for future releases.)_

### Module 4: Blocking Alerts & Enforced Action Gate

- **Non-Dismissible Action Gate:** Any Spine alert marked **Blocking** (or defaulting to blocking) takes over with a full-screen gate that cannot be dismissed until the underlying action is actually completed (e.g., log workout, check off habit, reply to follow-up, triage spend).
- **OS-Level Mobile Enforcement (deferred to `SPINE-1.3.x`; today the gate is in-app only):**
  - _Android:_ Full-screen overlay + Accessibility & UsageStats app-blocker that locks other apps until the Spine alert is cleared.
  - _iOS:_ Screen Time / FamilyControls shield blocking distracting apps + persistent critical/time-sensitive prompts until cleared in Spine.
- **Severity & Safety Controls:** Configurable severity tiers (_Soft Nudge_ vs. _Hard Block_), strict snooze limits (e.g., max 1 snooze or zero snooze), and a high-friction emergency override (e.g., typing a confirmation phrase + 60s cooldown).

---

## 3. Domain Modules

### Module 5: Vault (Passwords, Secrets & Personal Documents)

_1Password + Dashlane–grade zero-knowledge vault with personal document & expiry management folded in._

- **Zero-Knowledge Cryptography & Access Guards:**
  - Client-side Argon2id KDF + AES-256-GCM envelope encryption (Master Password + Secret/Recovery Key hierarchy); server stores opaque ciphertext only.
  - Biometric unlock, configurable auto-lock timeout, lock on background/screen-off, anti-screenshot protection, clipboard auto-clear (15–30s), **Travel Mode** (temporarily hide sensitive vaults), and printable **Emergency Kit PDF**.
- **Rich Item Templates:**
  - **Logins:** Multiple URLs, Android package / iOS bundle IDs, username/email, password, security questions, custom fields, and **auto-copy TOTP to clipboard immediately after password autofill**.
  - **Built-in TOTP 2FA Authenticator:** QR scan / `otpauth://` import → live 30s rotating codes.
  - **Passkeys (WebAuthn / FIDO2):** Store passwordless passkeys. *Native OS credential provider & autofill deferred to `SPINE-1.x` (requires native projects & device validation).*
  - **Payment Cards & Bank Accounts:** Card number, CVV, expiry, PIN, billing address, IFSC, account number, UPI ID, customer ID.
  - **Autofill Identities:** Name, phone, addresses, PAN/Aadhaar for quick form-filling.
  - **Developer Secrets:** SSH keys, API keys, `.env` bundles, DB credentials, software licenses.
  - **Wi-Fi Logins** (with shareable QR code), **Secure Notes**, **Recovery Codes**, **Password History** (versioned previous passwords), and **Encrypted Attachments**.
- **Personal Documents & Expiry Tracking (Folded In):**
  - Encrypted storage for scans/PDFs of IDs (Aadhaar, PAN, Passport, Driving License), resumes, certificates, tax filings, insurance policies, and warranties.
  - Structured quick-copy metadata (document number, issue/expiry dates) and automated **Watchtower / Blocking Alerts** before expirations or warranty cutoffs.
- **Watchtower / Vault Health & Scheduled Audits:**
  - **0–100 Vault Health Score** tracked over time.
  - **Automated Weekly / Monthly Security Audit:** Surfaces weak passwords (offline entropy), reused passwords, stale/old passwords, compromised passwords (opt-in k-anonymity HIBP breach check), missing 2FA on 2FA-capable sites, insecure `http://` URLs, expiring cards/documents, and email breach checks — with optional **Blocking Alerts** for critical findings.
- **Smart Generator & Password Rotation:**
  - Configurable password, memorable passphrase, and PIN generator + generator history log.
  - Per-item/category **Rotation Schedules** (e.g., 90 days for banking/email/root) with a **Guided Rotation Flow** (opens change-password URL, generates replacement, archives old password to Password History, updates item).
  - **Masked Email / Alias Support** for isolating spam and breaches.
- **Autofill, Anti-Phishing & Migration:**
  - Native OS Autofill Provider (iOS/Android) *deferred to `SPINE-1.x`*; strict domain/app-ID anti-phishing matching, and 1-click import from 1Password (`.1pux`/CSV), Dashlane, Bitwarden, and Chrome/Safari/Firefox.

### Module 6: INR Finance Tracker

_Lean, practical double-entry INR personal finance engine._

- **Double-Entry Core:**
  - Strict integer paise (`INR`) storage across `ASSET` (Bank, UPI, **Cash in Hand**, etc.), `LIABILITY` (Credit Cards, Loans/EMIs), `INCOME`, `EXPENSE`, and `EQUITY`.
  - Core CRUD for Transactions (transfers, multi-splits), Accounts (including Cash in Hand), Category Budgets, Subscriptions/Recurring Bills, **EMIs & Loans**, and **Credit Cards**.
  - **IOUs / Split Expenses:** Track money lent to or owed by friends/contacts (linked to Personal CRM) with partial settlements and follow-up nudges.
- **Automated Ingestion & Categorization:**
  - **Primary Finance Email Parser:** Polls Gmail/IMAP App-Password or receives custom-domain inbound webhooks to auto-populate transactions.
  - **Optional On-Device Ingestion:** Android SMS & Notification listener (Canara Bank, HDFC Bank, Google Pay / UPI) with SHA-256 cross-channel deduplication, iOS Shortcuts hook, and PDF/CSV statement importer.
  - **Rule-Based Auto-Categorization:** Normalizes messy merchant strings into clean merchants/categories automatically + fast triage inbox for unknown entries.
- **Budgets, Credit Cards, EMIs & Analytics:**
  - Monthly category budget envelopes + live **Daily Safe-to-Spend** rate.
  - **Credit Card Tracker:** Statement cycle, due date, billed vs. unbilled spend, utilization %, and **Blocking Alert** before due dates.
  - **EMIs & Loans Tracker:** Principal, monthly EMI, remaining tenure/balance, and payment calendar.
  - **Subscriptions & Recurring Bills:** Upcoming debit calendar, fixed monthly burn total, and pre-renewal alerts.
  - Cashflow (Income vs. Expense), category breakdowns, net cash position, and savings goal progress synced to **Goals**.
- **Explicitly Excluded:** Investments/portfolio tracking and automatic finance-to-vault invoice uploading.

### Module 7: Tasks & Projects

- **Core Task CRUD & Metadata:** Title, Markdown description, due date & time, scheduled date, priority (`P1`–`P4`), estimated duration, tags, status (`Todo`, `In Progress`, `Waiting`, `Done`, `Cancelled`), nested subtasks/checklists, flexible recurrence, Todoist-style natural-language quick-add, and **Blocking Task** flag.
- **Projects & Organization:** Status (`Active`, `On Hold`, `Completed`, `Archived`), target deadline, auto-calculated `% complete` rollup, **List** and **Kanban Board** views, and task dependencies (`Blocked By`).
- **Smart Views & Templates:** Today, Upcoming, Inbox, Custom Saved Filters, reusable checklist/project templates, and one-tap overdue rollover/triage.
- **Cross-Module Hooks:** Drag onto **Calendar** to time-block; link to Goals, Knowledge Base, Job CRM, or Contacts; launch **Focus Timer** directly from any task.

### Module 8: Calendar & Time-Blocking

- **Standalone Primary Calendar:** Built to replace external calendar apps (no Google Calendar dependency).
- **Views & Events:** Day, 3-Day, Week, Month, and Agenda views; recurring events, meeting links, location, notes, and **Blocking Alert** reminders.
- **Native Time-Blocking:** Drag/schedule Tasks onto calendar slots; visual distinction between Fixed Events and Time-Blocked Tasks; toggleable overlays (Task deadlines, EMI/CC due dates, Habits, Job interviews); reusable Day/Routine templates.
- **Event Sharing:** Export/share any Spine event as a standard `.ics` invite or clean text summary; import incoming `.ics` invites.

### Module 9: Goals & Milestones

- **Hierarchy & Tracking Modes:** Organized by life area and horizon (Quarterly, Yearly, Custom) with 3 modes: **Milestone-based** (linked Tasks/Projects), **Numeric/Metric Target**, and **Habit-linked**.
- **Auto-Updated Progress:** Pulls live metrics automatically from Finance, Tasks/Projects, Job CRM, and Health & Fitness.
- **Accountability:** On-Track / Behind / At-Risk pace indicator, weekly check-in prompt (feeds Reviews), and "Why" & Anti-Goals fields.

### Module 10: Habits & Reset Arcs

_UI inspired by Life Reset._

- **Habit Engine:** Daily, X-times-per-week, specific-weekdays, and Quit/Avoid (negative habits with relapse/trigger log); binary or measurable targets; streaks with configurable grace days; GitHub-style annual heatmaps; Morning/Afternoon/Evening routines.
- **Reset Arcs:** 30-day, 66-day, and 90-day discipline sprints with daily non-negotiable quests, completion progress rings, daily discipline score (`0–100%`), and hard-mode vs. limited skip tokens.
- **Enforcement & Auto-Completion:** Cutoff **Blocking Alerts** for missed daily quests; auto-checks habits from Health workouts, Focus/Screen Time limits, and Daily Journal entries.

### Module 11: Focus, Time Tracker & Digital Wellbeing

_UI inspired by Regain + strict hard-mode blocking._

- **Allowlist (Default-Deny) App Blocker & Weekly Grace Allowance:**
  - Blocks **all apps by default** except an explicit **Always-Allowed Whitelist** (e.g., Spine, Dialer, UPI/Banking, Maps, Camera).
  - Configurable **Weekly / Daily Grace Time Bank** for non-whitelisted apps; hard-locks non-whitelisted apps when exhausted.
  - Optional **Earn-to-Unlock** requiring daily Reset Arc/habit completion before spending grace time.
- **Screen Time & Reels/Shorts Limiter:** Per-app daily caps, scheduled lockouts, and Reels/Shorts counter + feed blocker (Android Accessibility view detection; iOS Screen Time limits).
- **NSFW Content & Input Blocker (Strict Discipline Mode):**
  - On-device local VPN/DNS adult domain filter blocking NSFW sites system-wide.
  - Real-time keyword/typing blocker preventing typing or submitting NSFW queries/URLs (Android Accessibility Service; iOS Screen Time Adult Restrictions + Content Blocker + Spine hardened browser).
  - Anti-tamper cooldown / Device Admin lock so rules cannot be impulsively disabled.
- **Deep-Work Focus Timer & Time Tracking:** Pomodoro/custom/stopwatch modes, strict focus lock (freezes grace allowance), task/project time logging, and live lock-screen countdown (iOS Live Activity / Android ongoing notification).

### Module 12: Knowledge Base & Daily Journal

_Proper Obsidian + Notion-style Second Brain with folders, bookmarks, and built-in daily journaling (no PARA)._

- **Organization & Structure:** **Folders & Nested Folders** (clean folder tree), `#tags`, pinned hubs/MOCs, and a customizable status pipeline (e.g., `Inbox` → `In Progress` → `Reference` → `Archived`).
- **Rich Editor & Views:** Collapsible toggles, callouts, checklists, syntax-highlighted code blocks, tables, LaTeX math, Mermaid diagrams, structured note properties/frontmatter, embeds/transclusion (`![[Note#Section]]`), reusable templates, and filtered **List / Table / Card / Board** views.
- **Linking, Graph & Search:** `[[Bi-directional wiki-links]]`, backlinks panel, unlinked mentions detection, orphan/inbox triage, per-note local connection graph (full graph on web/desktop), and instant offline SQLite **FTS5** search.
- **Bookmarks & Reading Queue (Folded In):** 1-tap share-sheet/Inbox capture, offline clean-text reader snapshot, queue status (`To Read/Watch` → `In Progress` → `Done`), progressive summarization/highlights, spaced resurfacing, and optional inline flashcards.
- **Built-in Daily Journal (Folded In):**
  - Date-anchored daily notes (`YYYY-MM-DD`) with calendar navigator.
  - Built-in Journal Templates (_Morning Intention_, _Evening Shutdown_, _Daily Log_, _Weekly Review_ + custom).
  - Mood & Energy (`1–5`) properties (feeds Reviews & Analytics), per-entry or journal-wide **AES-256-GCM encryption**, photo/voice attachments, auto-checks _Journal_ habit, and optional nightly **Blocking Alert**.
- **Safety & Portability:** Local version history snapshots and standard `.md` import/export.

### Module 13: Health & Fitness

- **Workout Logger:** Offline pre-seeded **`free-exercise-db`** (~800+ exercises + custom), reusable split templates, sets/reps/weight/RPE, warm-up/working/drop/failure sets, inline previous-session targets, automatic PR detection, auto-start rest timer with haptics & lock-screen live timer, and progressive overload charts.
- **Nutrition & Hydration:**
  - Daily calorie + macro targets (Protein, Carbs, Fat).
  - Offline **IFCT (Indian) + USDA** base food database + 1-tap **"My Meals"** saved meals & custom foods _(no barcode scanner)_.
  - **Smart Hydration Reminders:** Configurable interval nudges with 1-tap `+250 ml` / `+500 ml` notification logging and optional **Blocking Alert** if `0 ml` logged for 3+ hours.
- **Sleep, Body Metrics & Meds:**
  - Sleep log & **`0–100` Sleep Quality Score** (50% duration vs. target + 25% bedtime consistency + 25% 1-tap morning check-in; optional phone screen-off/on auto-suggest + bedtime **Blocking Alert**).
  - Body weight (7-day moving average), measurements, encrypted progress photos, and daily supplements/medications checklist with reminders.

### Module 14: Job Tracker (CRM — Lean & Minimal)

- **Pipeline & Dossier:** Kanban/List pipeline (`Wishlist` → `Applied` → `OA` → `Interview` → `Offer` / `Rejected` / `Ghosted`) with stage history, role/CTC/URL/source, offline JD snapshot, and linked resume PDF from **Vault**.
- **Interviews & Follow-Ups:** Round-by-round interview logs, recruiter/referral contacts (linked to Personal CRM), linked **Knowledge Base** prep notes, "No reply in N days" follow-up nudges, and funnel analytics.

### Module 15: Email Tracker & Follow-Ups

- **Pluggable Transport:**
  - _Domain-Free Mode (Default):_ Shared **Gmail/IMAP App-Password** sync + manual outreach logging + scheduled follow-ups.
  - _Custom-Domain Mode (Optional):_ Self-hosted SMTP relay + lightweight `1x1` open-tracking pixel & click-redirect endpoint.
- **Follow-Up Automation:** "No reply in N days" nudges (auto-resolves on IMAP reply; fires **Blocking Alert** and/or Task on timeout), reusable outreach templates, linked to Job CRM, Contacts, and Projects.

### Module 16: Personal CRM / Contacts

- **People Directory:** Name, phone, email, social links, relationship tags, company/role, birthday, and notes.
- **Interaction & Nudges:** Quick interaction log, periodic "keep in touch" reminders, birthday Calendar events, and links to Finance IOUs, Job CRM, Email Tracker, and Knowledge Base (`[[@Person]]`).

### Module 17: Reviews & Analytics

_(Note: Platform Core Modules 1–4 + Domain Modules 5–17 = 17 total modules across the OS.)_

- **Auto-Generated Scorecards:** Weekly, Monthly, and Yearly rollups pulling live stats across Discipline/Habits/Screen Time, Finance, Health, Tasks/Goals/Job CRM, and Journal Mood/Energy.
- **Guided Reflection:** Saves review snapshots into **Knowledge Base → Journal** with an optional Sunday evening **Blocking Alert**.

---

## 4. Ecosystem Surfaces & Deferred Scope

- **Mobile Autofill, Widgets, Live Timers & OS Enforcement (`SPINE-1.1.x`–`1.3.x`):** System Autofill Provider (`1.1.x`), Home/Lock-Screen Widgets & Live Timers (`1.2.x`), and full OS-level Allowlist/Reels/NSFW enforcement (`1.3.x`).
- **Web, Desktop & Browser Suite (`SPINE-2.0.x`–`2.2.x`):** Responsive Web App (`2.0.x`), Tauri Desktop App with synced Desktop Allowlist/NSFW blocker, full Knowledge Base graph, bulk PDF drag-and-drop, and global quick-capture `Cmd/Ctrl + Space` (`2.1.x`), plus Browser Extensions and Standalone Hardened Browser Shell (`2.2.x`).
- **Deferred (Post-v2, `SPINE-3.0.x`–`3.2.x`):** Opt-in AI Copilot (`3.0.x`), External Webhooks & Connectors (`3.1.x`), and Wearables (`3.2.x`).

---

## 5. Release Milestones (`SPINE-0.1.0` to `SPINE-3.2.2`)

See [04-ROADMAP-SLICES.md](./04-ROADMAP-SLICES.md) for the full patch-level (`MAJOR.MINOR.PATCH`) breakdown.

- **`SPINE-0.1.x` — Core Foundation, Auth, Sync & OS Backbone (`0.1.0`–`0.1.6`):** Repo skeleton, low-RAM Docker Compose, local SQLite (`WAL` + `FTS5`) + `local_sync_outbox`, delta sync, dual-layer auth + biometrics + recovery key/backup codes, Universal Inbox, Today Dashboard, `entity_links`, Internal Automation Engine, and Blocking Alerts core.
- **`SPINE-0.2.x` — Vault (`0.2.0`–`0.2.6`):** Full 1Password/Dashlane-grade Vault (rich templates, TOTP authenticator, passkeys, developer secrets, Personal Documents & Expiry Tracking, Watchtower weekly/monthly audits, Password History, Guided Rotation, Travel Mode, Emergency Kit PDF, 1-click import).
- **`SPINE-0.3.x` — INR Double-Entry Finance Tracker (`0.3.0`–`0.3.6`):** Integer paise ledger, Cash in Hand, primary Email ingestion, optional SMS/Shortcuts/PDF ingestion, auto-categorization, category budgets + Daily Safe-to-Spend, Credit Card & EMI/Loan trackers, subscriptions, and IOUs.
- **`SPINE-0.4.x` — Tasks, Projects, Calendar & Goals (`0.4.0`–`0.4.4`):** Tasks CRUD + NLP quick-add, Projects (List/Kanban, dependencies), Standalone Primary Calendar & Time-Blocking (`.ics` share/import), and Goals & Milestones (auto-updated cross-module metrics).
- **`SPINE-0.5.x` — Habits, Reset Arcs, Focus & Digital Wellbeing (`0.5.0`–`0.5.4`):** Habit Engine + heatmaps, 30/66/90-day Reset Arcs (Life Reset–inspired UI), Deep-Work Focus Timer, Allowlist (Default-Deny) App Blocker + Weekly Grace Allowance, and Reels/Shorts + NSFW DNS/Keyword Blocker (Regain-inspired UI).
- **`SPINE-0.6.x` — Knowledge Base & Daily Journal (`0.6.0`–`0.6.4`):** Nested folders, rich Markdown, `[[wiki-links]]`, FTS5 search, filtered views, Bookmarks & Reading Queue, and encrypted Daily Journal templates.
- **`SPINE-0.7.x` — Health & Fitness (`0.7.0`–`0.7.3`):** Offline `free-exercise-db` Workout Logger + PR/rest timer, IFCT+USDA Nutrition + 1-tap My Meals, Smart Hydration reminders, Sleep Quality Score, Body Metrics, and Supplements/Meds.
- **`SPINE-0.8.x` — Job CRM, Email Tracker, Personal CRM & Reviews (`0.8.0`–`0.8.3`):** Lean Job Application CRM, Email Tracker & Follow-Ups, lightweight Personal CRM / Contacts, and automated Weekly/Monthly/Yearly Reviews & Analytics.
- **`SPINE-0.9.x` — Pre-Release Hardening, Backup & QA (`0.9.0`–`0.9.2`):** `.spinebackup` encrypted backup/restore, low-RAM VPS profiling, offline conflict stress tests, security/crypto audit, and full mobile UI/test verification.
- **`SPINE-1.0.x` — Self-Hostable v1 Mobile Release & Hardening (`1.0.0`–`1.0.2`):** Production mobile app + 2-container Docker Compose deployment, nightly DB/backup snapshots, and sync diagnostics.
- **`SPINE-1.1.x` — Mobile System Autofill & Share/Capture Hooks (`1.1.0`–`1.1.3`):** Android/iOS Autofill Providers, Share Sheet & Text-Selection Capture, Quick Settings Tiles / Action Button / Shortcuts.
- **`SPINE-1.2.x` — Home/Lock Screen Widgets & Live Timers (`1.2.0`–`1.2.3`):** Today, Reset Arc, Hydration, Safe-to-Spend, Focus/Grace, Quick Capture widgets, plus iOS Live Activities & Android Ongoing Notifications.
- **`SPINE-1.3.x` — Deep OS-Level Blocking & Anti-Tamper Enforcement (`1.3.0`–`1.3.3`):** Android Accessibility/Overlay/UsageStats/Local VPN-DNS/Device Admin & iOS Screen Time/FamilyControls/Content Blocker.
- **`SPINE-2.0.x` — Responsive Web App (`2.0.0`–`2.0.3`):** Offline-first IndexedDB/SQLite-WASM web client covering all Platform Core and Domain modules.
- **`SPINE-2.1.x` — Desktop App (Tauri) & Power Tools (`2.1.0`–`2.1.4`):** Native Tauri shell, `Cmd/Ctrl + Space` quick-capture, multi-pane Knowledge Base + Backlink Graph, bulk PDF drag-and-drop, and synced Desktop Allowlist/NSFW blocker.
- **`SPINE-2.2.x` — Browser Extensions & Hardened Browser (`2.2.0`–`2.2.3`):** Chrome/Firefox/Brave/Safari extensions (autofill, web/job clipper, site blocker) and standalone hardened browser shell.
- **`SPINE-3.0.x` — Opt-In AI Copilot & Intelligence Layer (`3.0.0`–`3.0.5`):** BYOK / local Ollama gateway, zero-knowledge firewall, multi-action capture, Second Brain RAG, meal/email fallback parsers, plain-English automation compiler, and cross-domain coaching.
- **`SPINE-3.1.x` — External Webhooks & Connectors (`3.1.0`–`3.1.1`):** Signed inbound/outbound webhooks, Telegram/Discord, GitHub, and RSS connectors.
- **`SPINE-3.2.x` — Wearables Ecosystem (`3.2.0`–`3.2.2`):** Tier 1 Health Connect / Apple HealthKit sync + wrist notification actions; Tier 2 Wear OS / watchOS companion app, Gym Mode, and wrist TOTP.
