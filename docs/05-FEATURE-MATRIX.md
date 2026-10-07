# Spine — Complete Module Feature Matrix

> **Status:** this is the planned feature matrix. Only the `SPINE-0.1.x`
> backbone is implemented; see [02-ARCHITECTURE.md](./02-ARCHITECTURE.md).

## Platform Core (The OS Backbone)
1. **Identity, Security & Offline Sync:** Dual-layer auth (account + TOTP/8 backup codes vs. Vault Master Password); biometric unlock; 24-word Vault Recovery Key; offline SQLite (`WAL`) + atomic outbox; delta push/pull with tombstones; `.spinebackup` encrypted export/import.
2. **Unified Dashboard ("Today") & Universal Inbox:** Single daily command center (calendar, tasks, Reset Arcs, bills/EMIs, follow-ups, blocking alerts); 2-second Universal Inbox (text, link, photo, voice, share-sheet) with 1-tap triage.
3. **Cross-Module Links & Internal Automation Engine:** Universal `entity_links` across all modules; native Trigger → Condition → Action workflow builder *(external webhooks/connectors deferred)*.
4. **Blocking Alerts & Enforced Action Gate:** Non-dismissible full-screen gate until required action is completed; Android Overlay/Accessibility/UsageStats & iOS Screen Time/FamilyControls enforcement; severity tiers, snooze limits, high-friction emergency override.

## Domain Modules
5. **Vault (Passwords, Secrets & Personal Documents):** 1Password/Dashlane-grade zero-knowledge Argon2id + AES-256-GCM vault; logins, auto-copy TOTP, passkeys, cards, bank accounts, identities, dev secrets, Wi-Fi QR, password history, Travel Mode, Emergency Kit; folded-in **Personal Documents & Expiry Tracking** (Aadhaar, PAN, Passport, DL, resumes, insurance, warranties); Watchtower 0–100 health score & weekly/monthly audits; guided password rotation; OS autofill & 1-click import.
6. **INR Finance Tracker:** Double-entry integer paise (`INR`) ledger; Transactions, Accounts (incl. **Cash in Hand**), Budgets, Subscriptions, **EMIs/Loans**, **Credit Cards**, IOUs; primary **finance email parser** + optional SMS/Shortcuts/PDF/CSV ingestion; rule-based auto-categorization; **Daily Safe-to-Spend**; CC & EMI due-date Blocking Alerts *(no investments module, no auto-upload of invoices to Vault)*.
7. **Tasks & Projects:** Task CRUD (Markdown, P1–P4, subtasks, recurrence, NLP quick-add, Blocking Task flag); Projects (List & Kanban Board, `% complete` rollup, dependencies); Today/Upcoming/Inbox/Filters; templates & overdue rollover.
8. **Calendar & Time-Blocking:** Standalone primary calendar (no Google Calendar dependency); Day/3-Day/Week/Month/Agenda views; native task time-blocking; toggleable module overlays; day templates; `.ics` event sharing & import.
9. **Goals & Milestones:** Milestone, Numeric/Metric, and Habit-linked goals; auto-updated progress from Finance/Tasks/Job CRM/Health; pace indicator, weekly check-ins, "Why" & Anti-Goals.
10. **Habits & Reset Arcs:** Daily/weekly/weekday/quit habits with grace days & heatmaps; Morning/Afternoon/Evening routines; 30/66/90-day Reset Arcs with daily quests, progress rings & discipline score; cutoff Blocking Alerts & cross-module auto-check.
11. **Focus, Time Tracker & Digital Wellbeing:** **Allowlist (Default-Deny) App Blocker + Weekly Grace Allowance** (optional Earn-to-Unlock); Reels/Shorts counter & blocker; system-wide **NSFW DNS + keyword/input blocker** with anti-tamper lock; Pomodoro/custom/stopwatch Focus Timer with strict lock & live lock-screen countdown.
12. **Knowledge Base & Daily Journal:** Nested folders (no PARA), `#tags`, customizable status pipeline; rich Markdown (toggles, callouts, code, LaTeX, Mermaid, properties, transclusion, filtered views); `[[wiki-links]]`, backlinks, unlinked mentions, FTS5 search; folded-in **Bookmarks & Reading Queue** (offline snapshot, highlights, spaced resurfacing, flashcards); folded-in **Daily Journal** (date-anchored notes, templates, mood/energy `1–5`, per-entry/vault AES-256-GCM encryption).
13. **Health & Fitness:** Offline `free-exercise-db` (~800+ exercises), split templates, sets/reps/weight/RPE, PR detection, auto rest timer, overload charts; offline IFCT+USDA food DB + 1-tap **My Meals** *(no barcode scanner)*; smart **Hydration reminders** (`+250 ml` notification action); `0–100` **Sleep Quality Score**; body weight (7-day avg) & supplements/meds reminders.
14. **Job Tracker (CRM — Lean):** Kanban/List pipeline (`Wishlist` to `Offer`/`Rejected`/`Ghosted`), role/CTC/URL, offline JD snapshot, linked Vault resume, interview logs, recruiter contacts, Knowledge Base prep links, follow-up nudges, funnel stats.
15. **Email Tracker & Follow-Ups:** Shared Gmail/IMAP App-Password sync + manual outreach (or optional custom-domain SMTP + pixel/click tracking); "No reply in N days" auto-nudges & templates.
16. **Personal CRM / Contacts:** People directory, interaction logs, "keep in touch" nudges, birthday calendar events, linked to Finance IOUs, Job CRM, Email & Knowledge Base.
17. **Reviews & Analytics:** Auto-generated Weekly/Monthly/Yearly scorecards across all modules, saved into Knowledge Base → Journal with optional Sunday Blocking Alert.

## Ecosystem Surfaces & Deferred
- **Surfaces:** OS Autofill/Share Sheet/Shortcuts (`SPINE-1.1.x`); Home/lock-screen widgets & Live Timers (`SPINE-1.2.x`); Deep OS Allowlist/Reels/NSFW enforcement (`SPINE-1.3.x`); Responsive Web App (`SPINE-2.0.x`); Tauri Desktop App with synced Desktop Blocker (`SPINE-2.1.x`); Browser extensions & hardened browser (`SPINE-2.2.x`).
- **Deferred (Post-v2):** Opt-in AI Copilot & Intelligence Layer (`SPINE-3.0.x`), External third-party webhooks/connectors (`SPINE-3.1.x`), and Wearables (`SPINE-3.2.x`).
