export type DocTier = "Quick Starts" | "Learn" | "Guides" | "Reference";

export type DocChapterId =
  | "quickstart"
  | "topology"
  | "crypto"
  | "sync"
  | "alerts"
  | "android"
  | "finance"
  | "remote-mac"
  | "oauth-guide"
  | "ops-guide"
  | "schema-ref"
  | "api-env-ref";

export interface DocChapterMeta {
  id: DocChapterId;
  tier: DocTier;
  label: string;
  eyebrow: string;
  color: string;
  readTime: string;
  summary: string;
  keywords: string;
  toc: { id: string; label: string }[];
}

export const DOC_TIERS: DocTier[] = ["Quick Starts", "Learn", "Guides", "Reference"];

export const DOC_CHAPTERS: DocChapterMeta[] = [
  {
    id: "quickstart",
    tier: "Quick Starts",
    label: "Quick Start (3 Modes)",
    eyebrow: "QUICK START · INSTALL TO WORKING SYSTEM",
    color: "var(--c-emerald)",
    readTime: "4 min",
    summary:
      "Three verified paths to run Spine: 60-second Local-Only Android APK, production Docker + PostgreSQL 16 over Tailscale, and the Node 24 contributor dev loop.",
    keywords: "quickstart docker compose postgres local-only apk qr pairing bootstrap pnpm dev",
    toc: [
      { id: "qs-modes", label: "Choose Your Deployment Mode" },
      { id: "qs-local", label: "Mode 1: Local-Only Android (60s)" },
      { id: "qs-docker", label: "Mode 2: Self-Hosted Docker + Postgres 16" },
      { id: "qs-dev", label: "Mode 3: Local Contributor Dev Loop" },
    ],
  },
  {
    id: "topology",
    tier: "Learn",
    label: "Topology & Entity Registry",
    eyebrow: "LEARN 01 · MONOREPO & CODE GENERATION",
    color: "var(--c-sky)",
    readTime: "5 min",
    summary:
      "How Spine's pnpm + Turborepo monorepo derives SQLite DDL, PostgreSQL 16 DDL, FTS5 search projections, and runtime Zod validation from one EntitySpec registry.",
    keywords: "monorepo topology entity-specs zod sql migrations sqlite postgres fts5",
    toc: [
      { id: "topo-map", label: "Workspace & Package Boundaries" },
      { id: "topo-registry", label: "Single-Source EntitySpec Pipeline" },
      { id: "topo-stack", label: "Pinned Stack Matrix" },
    ],
  },
  {
    id: "crypto",
    tier: "Learn",
    label: "Auth & Zero-Knowledge Crypto",
    eyebrow: "LEARN 02 · ARGON2ID + AES-256-GCM",
    color: "var(--c-amber)",
    readTime: "6 min",
    summary:
      "Two strictly independent cryptographic layers: server-peppered account sessions with rotating SHA-256 refresh tokens, and client-only DEK envelope encryption.",
    keywords:
      "argon2id aes-256-gcm dek master password vault recovery key totp backup codes biometric",
    toc: [
      { id: "cry-hierarchy", label: "Interactive Key Hierarchy" },
      { id: "cry-account", label: "Account Auth, TOTP & Session Rotation" },
      { id: "cry-vault", label: "Client DEK, Recovery Key & Biometrics" },
      { id: "cry-firewall", label: "FTS5 & Zero-Knowledge Firewall" },
    ],
  },
  {
    id: "sync",
    tier: "Learn",
    label: "SQLite WAL & Delta Sync",
    eyebrow: "LEARN 03 · REPLICATION & 3-WAY MERGE",
    color: "var(--c-cyan)",
    readTime: "7 min",
    summary:
      "Atomic local SQLite writes, UUIDv7 entities, idempotent batch push with three-way field merge, monotonic server_seq delta pull, cursor capping, and Dead-Letter Queue.",
    keywords: "sqlite wal outbox delta sync push pull three-way merge conflict cursor dead-letter",
    toc: [
      { id: "syn-write", label: "Atomic Local Write Transaction" },
      { id: "syn-push", label: "Push State Machine & 3-Way Merge" },
      { id: "syn-pull", label: "Delta Pull, Deferred Records & Cursor Safety" },
      { id: "syn-dlq", label: "Retry Backoff & Dead-Letter Queue" },
    ],
  },
  {
    id: "alerts",
    tier: "Learn",
    label: "Blocking Alerts & Verification",
    eyebrow: "LEARN 04 · DETERMINISTIC TCA & GATES",
    color: "var(--c-coral)",
    readTime: "5 min",
    summary:
      "How the deterministic Trigger-Condition-Action engine and module evaluators escalate missed deadlines into verified Blocking Alerts across client and server.",
    keywords: "blocking alert action gate verification snooze emergency override automation tca",
    toc: [
      { id: "alt-tca", label: "Deterministic TCA & Evaluators" },
      { id: "alt-verify", label: "Verified Completion Invariant" },
      { id: "alt-override", label: "Snooze Caps & High-Friction Override" },
    ],
  },
  {
    id: "android",
    tier: "Learn",
    label: "Android Native OS Modules",
    eyebrow: "LEARN 05 · 4 LOCAL EXPO NATIVE MODULES",
    color: "var(--c-coral)",
    readTime: "8 min",
    summary:
      "Internals of spine-blocker (WindowManager TYPE_ACCESSIBILITY_OVERLAY + AlarmManager), spine-widgets, spine-live-surface, and spine-system-hooks.",
    keywords:
      "android kotlin accessibility windowmanager overlay alarmmanager widgets live surface autofill tiles vpn",
    toc: [
      { id: "and-blocker", label: "spine-blocker: WindowManager & AlarmManager" },
      { id: "and-whitelist", label: "Hardcoded Safety Whitelist" },
      { id: "and-widgets", label: "spine-widgets: Zero-Private-Data Widgets" },
      { id: "and-hooks", label: "spine-live-surface & spine-system-hooks" },
    ],
  },
  {
    id: "finance",
    tier: "Learn",
    label: "INR Paise Double-Entry Ledger",
    eyebrow: "LEARN 06 · INTEGER PAISE & INGESTION",
    color: "var(--c-emerald)",
    readTime: "5 min",
    summary:
      "Zero-float INR accounting in integer paise across 5 account classes, Daily Safe-to-Spend math, credit card cycles, EMIs, and SHA-256 deduped Gmail ingestion.",
    keywords: "finance inr paise ledger safe-to-spend credit card loan emi iou gmail csv",
    toc: [
      { id: "fin-invariant", label: "Integer Paise & 5 Account Classes" },
      { id: "fin-sts", label: "Daily Safe-to-Spend Formula" },
      { id: "fin-gmail", label: "Gmail OAuth2 Polling & Deduplication" },
    ],
  },
  {
    id: "remote-mac",
    tier: "Learn",
    label: "Remote Mac Daemon Boundary",
    eyebrow: "LEARN 07 · ISOLATED LAN/TAILSCALE COMPANION",
    color: "var(--c-sky)",
    readTime: "4 min",
    summary:
      "Architecture and strict cryptographic isolation of the standalone Node 24 Mac companion daemon (port 8787) for coding agents, file streaming, and approvals.",
    keywords: "remote mac daemon tailscale websocket biometric approval state.db",
    toc: [
      { id: "mac-arch", label: "Daemon Store & WebSocket Protocol" },
      { id: "mac-isolation", label: "Vault & Sync Isolation Guarantees" },
    ],
  },
  {
    id: "oauth-guide",
    tier: "Guides",
    label: "Google OAuth2 (Gmail & GCal)",
    eyebrow: "GUIDE 01 · EXTERNAL INTEGRATIONS",
    color: "var(--c-amber)",
    readTime: "5 min",
    summary:
      "Configure one Google Cloud OAuth2 client to power automated Indian bank/UPI email parsing and two-way Google Calendar synchronization.",
    keywords: "google cloud oauth2 gmail finance query google calendar timezone etag",
    toc: [
      { id: "oa-console", label: "1. Create Google Cloud OAuth2 Credentials" },
      { id: "oa-env", label: "2. Configure Server Environment" },
      { id: "oa-query", label: "3. Customize Bank/UPI Search Query" },
    ],
  },
  {
    id: "ops-guide",
    tier: "Guides",
    label: "Backups, Releases & Debugging",
    eyebrow: "GUIDE 02 · PRODUCTION OPERATIONS",
    color: "var(--c-emerald)",
    readTime: "6 min",
    summary:
      "Run encrypted .spinebackup exports, nightly PostgreSQL snapshots, lockstep APK version bumps, GitHub Releases OTA publishing, and Android OEM permission fixes.",
    keywords:
      "backup spinebackup postgres dump apk release bump-version adb oxygenos restricted settings",
    toc: [
      { id: "ops-backup", label: "Database Backups & .spinebackup Archives" },
      { id: "ops-release", label: "Lockstep Versioning & GitHub Releases OTA" },
      { id: "ops-troubleshoot", label: "Troubleshooting Android & Docker Networking" },
    ],
  },
  {
    id: "schema-ref",
    tier: "Reference",
    label: "SQL Schema & 42 Entity Specs",
    eyebrow: "REFERENCE 01 · COMPLETE DATA MODEL",
    color: "var(--c-cyan)",
    readTime: "10 min",
    summary:
      "Every local SQLite table, server PostgreSQL platform table, sync metadata column, and searchable column specifications for all 42 registered domain entities.",
    keywords: "schema sql tables columns entity_specs local_sync_outbox sync_conflicts fts5",
    toc: [
      { id: "sch-common", label: "Universal Sync Columns" },
      { id: "sch-local", label: "Local SQLite System Tables" },
      { id: "sch-server", label: "Server Platform Tables" },
      { id: "sch-entities", label: "Interactive 42-Entity Registry Explorer" },
    ],
  },
  {
    id: "api-env-ref",
    tier: "Reference",
    label: "HTTP API, Env Vars & Glossary",
    eyebrow: "REFERENCE 02 · CONTRACTS & VOCABULARY",
    color: "var(--c-sky)",
    readTime: "9 min",
    summary:
      "Interactive HTTP API v1 endpoint inspector, complete fail-closed server environment variable reference, and canonical Spine domain glossary.",
    keywords: "http api endpoints json env variables glossary terms cors rate limit",
    toc: [
      { id: "ref-api", label: "Interactive HTTP API v1 Explorer" },
      { id: "ref-env", label: "Server Environment Variables" },
      { id: "ref-glossary", label: "Canonical Domain Glossary" },
    ],
  },
];

export interface EntitySpecDoc {
  table: string;
  module: string;
  fts: "Indexed" | "Ciphertext Excluded" | "Metadata Only";
  columns: string;
}

export const ENTITY_SPECS_CATALOG: EntitySpecDoc[] = [
  {
    table: "universal_inbox_items",
    module: "Inbox",
    fts: "Indexed",
    columns: "content_type, raw_text, url, media_ref, triaged_to_type, triaged_to_id, status",
  },
  {
    table: "entity_links",
    module: "Backbone",
    fts: "Metadata Only",
    columns: "source_type, source_id, target_type, target_id, relation_label",
  },
  {
    table: "automation_rules",
    module: "Automations",
    fts: "Indexed",
    columns: "name, is_enabled, trigger_event, condition_json, action_json",
  },
  {
    table: "blocking_alerts",
    module: "Discipline",
    fts: "Indexed",
    columns:
      "title, message, severity, required_action_type, required_entity_type, required_entity_id, snooze_count, max_snoozes, status, triggered_at_ms, snoozed_until_ms, resolved_at_ms, override_reason",
  },
  {
    table: "vault_items",
    module: "Vault",
    fts: "Ciphertext Excluded",
    columns:
      "item_type, is_favorite, travel_hidden, expires_at_ms, rotation_due_at_ms, encrypted_blob_json",
  },
  {
    table: "vault_item_history",
    module: "Vault",
    fts: "Metadata Only",
    columns: "vault_item_id, changed_at_ms, encrypted_blob_json",
  },
  {
    table: "ledger_accounts",
    module: "Finance",
    fts: "Indexed",
    columns:
      "name, type, sub_type, currency, balance_paise, credit_limit_paise, principal_paise, remaining_tenure_months, emi_amount_paise, institution, upi_id, color, icon, sort_order, is_hidden, is_closed, monthly_budget_paise",
  },
  {
    table: "ledger_entries",
    module: "Finance",
    fts: "Indexed",
    columns:
      "entry_group_id, leg_number, total_legs, entry_type, status, account_id, amount_paise, counterparty_account_id, note, merchant, category, tags, occurred_at_ms, posted_at_ms, is_reconciled, reconciled_at_ms, source, source_ref, deduplication_hash, credit_card_id, loan_emi_id, subscription_id",
  },
  {
    table: "ledger_rules",
    module: "Finance",
    fts: "Indexed",
    columns:
      "name, is_enabled, priority, match_merchant_contains, match_merchant_regex, match_note_contains, match_amount_min_paise, match_amount_max_paise, match_account_id, match_source, set_category, set_tags, set_account_id, set_counterparty_account_id",
  },
  {
    table: "budgets",
    module: "Finance",
    fts: "Metadata Only",
    columns:
      "category, period, period_start_ms, amount_paise, rollover_enabled, alert_threshold_pct, trigger_blocking_alert",
  },
  {
    table: "credit_cards",
    module: "Finance",
    fts: "Indexed",
    columns:
      "account_id, statement_day, payment_due_day, current_statement_start_ms, current_statement_end_ms, current_billed_paise, current_unbilled_paise, last_payment_paise, last_payment_at_ms, utilization_alert_pct, due_date_alert_days_before, trigger_blocking_alert_on_due, reward_program, reward_points",
  },
  {
    table: "loan_emis",
    module: "Finance",
    fts: "Indexed",
    columns:
      "account_id, original_principal_paise, interest_rate_annual_bps, tenure_months, emi_amount_paise, remaining_principal_paise, remaining_tenure_months, next_due_at_ms, total_paid_paise, total_interest_paid_paise, last_payment_paise, last_payment_at_ms, due_date_alert_days_before, trigger_blocking_alert_on_due",
  },
  {
    table: "subscriptions",
    module: "Finance",
    fts: "Indexed",
    columns:
      "name, merchant, amount_paise, currency, frequency, billing_day, start_at_ms, end_at_ms, category, account_id, reminder_days_before, trigger_blocking_alert, is_active, is_paused",
  },
  {
    table: "finance_ious",
    module: "Finance",
    fts: "Indexed",
    columns:
      "person_name, contact_id, direction, total_amount_paise, settled_amount_paise, currency, note, occurred_at_ms, due_at_ms, status, account_id, trigger_blocking_alert",
  },
  {
    table: "habits",
    module: "Habits",
    fts: "Indexed",
    columns:
      "title, description, habit_type, frequency_type, target_per_week, weekdays, measurement_type, target_value, unit, routine_slot, grace_days_per_week, cutoff_time_hhmm, blocking_alert_enabled, icon, is_archived, sort_order",
  },
  {
    table: "habit_checkins",
    module: "Habits",
    fts: "Metadata Only",
    columns: "habit_id, checkin_date, status, value, note, trigger_tag, source",
  },
  {
    table: "focus_sessions",
    module: "Focus",
    fts: "Indexed",
    columns:
      "mode, label, planned_duration_sec, actual_duration_sec, status, strict_lock, linked_habit_id, linked_task_id, linked_project_id, started_at_ms, resumed_at_ms, ended_at_ms, notes",
  },
  {
    table: "app_blocker_rules",
    module: "Focus",
    fts: "Metadata Only",
    columns:
      "rule_type, name, is_enabled, package_or_domain, daily_cap_mins, weekly_grace_mins, used_grace_mins, earn_to_unlock_enabled, earn_habit_ids, reels_blocked_today, nsfw_keywords, anti_tamper_lock_until_ms, allowed_apps",
  },
  {
    table: "projects",
    module: "Tasks",
    fts: "Indexed",
    columns: "title, description, status, target_deadline, icon, is_template, sort_order",
  },
  {
    table: "tasks",
    module: "Tasks",
    fts: "Indexed",
    columns:
      "project_id, parent_task_id, title, description_md, status, priority, due_date, due_time_hhmm, scheduled_date, estimated_mins, tags, recurrence_rule, is_blocking_task, blocked_by_task_ids, completed_at_ms, sort_order",
  },
  {
    table: "calendar_events",
    module: "Calendar",
    fts: "Indexed",
    columns:
      "title, description_md, location, start_date, end_date, start_time_hhmm, end_time_hhmm, is_all_day, kind, recurrence_rule, reminder_mins_before, is_blocking_reminder, linked_task_id, google_event_id, google_calendar_id, google_etag, ics_uid, color_tag, is_cancelled",
  },
  {
    table: "goals",
    module: "Goals",
    fts: "Indexed",
    columns:
      "title, why_md, anti_goals, mode, status, category, start_date, target_date, milestones, current_value, target_value, unit, is_currency_paise, auto_source, linked_entity_id, check_in_notes_md",
  },
  {
    table: "folders",
    module: "Knowledge",
    fts: "Indexed",
    columns: "name, parent_id, icon, sort_order",
  },
  {
    table: "notes",
    module: "Knowledge",
    fts: "Indexed",
    columns: "title, body_md, folder_id, status_id, tags, is_pinned_hub, icon, properties",
  },
  {
    table: "note_versions",
    module: "Knowledge",
    fts: "Metadata Only",
    columns: "note_id, title, body_md, summary, captured_at_ms",
  },
  {
    table: "bookmarks",
    module: "Knowledge",
    fts: "Indexed",
    columns:
      "url, title, excerpt, reader_snapshot_md, status, tags, highlights, flashcards, next_resurface_date, is_favorite",
  },
  {
    table: "journal_entries",
    module: "Journal",
    fts: "Ciphertext Excluded",
    columns:
      "entry_date, template, title, body_md, mood, energy, tags, attachments, is_encrypted, encrypted_envelope_json",
  },
  {
    table: "exercises",
    module: "Health",
    fts: "Indexed",
    columns: "name, muscle_group, equipment, is_custom, instructions",
  },
  {
    table: "workouts",
    module: "Health",
    fts: "Indexed",
    columns: "title, split_name, started_at_ms, ended_at_ms, notes, exercise_names",
  },
  {
    table: "workout_sets",
    module: "Health",
    fts: "Metadata Only",
    columns: "workout_id, exercise_name, set_type, reps, weight_kg, rpe, is_pr, logged_at_ms",
  },
  {
    table: "foods",
    module: "Health",
    fts: "Indexed",
    columns: "name, source, serving_label, calories, protein_g, carbs_g, fat_g",
  },
  {
    table: "saved_meals",
    module: "Health",
    fts: "Indexed",
    columns: "name, items",
  },
  {
    table: "nutrition_logs",
    module: "Health",
    fts: "Indexed",
    columns: "log_date, slot, food_name, servings, calories, protein_g, carbs_g, fat_g",
  },
  {
    table: "hydration_logs",
    module: "Health",
    fts: "Metadata Only",
    columns: "log_date, amount_ml, logged_at_ms",
  },
  {
    table: "sleep_logs",
    module: "Health",
    fts: "Metadata Only",
    columns:
      "sleep_date, bedtime_hhmm, wake_hhmm, duration_mins, morning_rating, quality_score, notes",
  },
  {
    table: "body_metrics",
    module: "Health",
    fts: "Metadata Only",
    columns: "metric_date, weight_kg, waist_cm, body_fat_pct, photo_uri",
  },
  {
    table: "supplement_meds",
    module: "Health",
    fts: "Metadata Only",
    columns: "name, dosage, schedule_slot, taken_dates",
  },
  {
    table: "job_apps",
    module: "Career CRM",
    fts: "Indexed",
    columns:
      "company, role, stage, ctc_lpa, url, source, jd_snapshot_md, vault_resume_id, recruiter_name, applied_date, interview_rounds, notes",
  },
  {
    table: "email_reminders",
    module: "Career CRM",
    fts: "Indexed",
    columns:
      "recipient_name, recipient_email, subject, sent_date, follow_up_days, status, notes, template_name",
  },
  {
    table: "contacts",
    module: "Contacts",
    fts: "Indexed",
    columns:
      "name, company, role, email, phone, birthday_mmdd, keep_in_touch_days, last_contacted_date, tags, notes",
  },
  {
    table: "contact_interactions",
    module: "Contacts",
    fts: "Metadata Only",
    columns: "contact_id, interaction_date, channel, summary",
  },
  {
    table: "review_snapshots",
    module: "Reviews",
    fts: "Indexed",
    columns:
      "period, period_label, start_date, end_date, tasks_completed, habits_checkins, focus_mins, workouts_count, journal_entries, jobs_applied, summary_md, saved_to_journal",
  },
];

export interface ApiEndpointDoc {
  method: "GET" | "POST" | "PUT" | "PATCH" | "DELETE";
  path: string;
  auth: "Public" | "Bearer JWT" | "Setup Token";
  desc: string;
  requestSample?: string;
  responseSample: string;
}

export const API_ENDPOINTS_CATALOG: ApiEndpointDoc[] = [
  {
    method: "GET",
    path: "/health",
    auth: "Public",
    desc: "Container liveness & active database adapter check",
    responseSample: `{
  "ok": true,
  "version": "1.0.2",
  "dbMode": "postgres"
}`,
  },
  {
    method: "GET",
    path: "/api/v1/auth/status",
    auth: "Public",
    desc: "Single-owner bootstrap status, 2FA flag, and server version",
    responseSample: `{
  "ownerExists": true,
  "twoFactorEnabled": true,
  "vaultConfigured": true,
  "version": "1.0.2"
}`,
  },
  {
    method: "POST",
    path: "/api/v1/auth/sign-up",
    auth: "Setup Token",
    desc: "Creates the singleton Owner account (Argon2id + SPINE_PASSWORD_PEPPER)",
    requestSample: `{
  "email": "owner@spine.local",
  "name": "Owner",
  "password": "<strong-login-password>",
  "setupToken": "spn_setup_..."
}`,
    responseSample: `{
  "user": { "id": "0193...", "email": "owner@spine.local" },
  "tokens": { "access_token": "eyJ...", "refresh_token": "spn_rt_..." }
}`,
  },
  {
    method: "POST",
    path: "/api/v1/auth/sign-in",
    auth: "Public",
    desc: "Issues JWT access token + rotating SHA-256 refresh token (or 2FA ticket)",
    requestSample: `{
  "email": "owner@spine.local",
  "password": "<login-password>"
}`,
    responseSample: `{
  "twoFactorRequired": false,
  "tokens": {
    "access_token": "eyJhbGciOiJIUzI1NiIs...",
    "refresh_token": "spn_rt_8f91c2a0...",
    "expires_in": 900
  }
}`,
  },
  {
    method: "POST",
    path: "/api/v1/auth/refresh",
    auth: "Public",
    desc: "Rotates refresh token; revokes session family on replay detection",
    requestSample: `{ "refresh_token": "spn_rt_8f91c2a0..." }`,
    responseSample: `{
  "access_token": "eyJhbGciOiJIUzI1NiIs...",
  "refresh_token": "spn_rt_d402a91b...",
  "expires_in": 900
}`,
  },
  {
    method: "POST",
    path: "/api/v1/auth/2fa/verify",
    auth: "Bearer JWT",
    desc: "Verifies RFC 6238 TOTP code and issues 8 Argon2id-hashed Account Backup Codes",
    requestSample: `{ "code": "492810" }`,
    responseSample: `{
  "verified": true,
  "backupCodes": ["A9F2-77C1", "B31D-90E4", "...6 more"]
}`,
  },
  {
    method: "PUT",
    path: "/api/v1/auth/vault-keys",
    auth: "Bearer JWT",
    desc: "Stores opaque client-wrapped AES-256-GCM DEK bundle (zero plaintext exposure)",
    requestSample: `{
  "bundle": {
    "kdf": { "alg": "argon2id", "memKiB": 65536, "t": 3, "p": 1 },
    "masterWrappedDek": "v1:gcm:iv=9a3f81c2:tag=e812b0:ct=44f9...",
    "recoveryWrappedDek": "v1:gcm:iv=2b10c884:tag=90aa12:ct=71de..."
  }
}`,
    responseSample: `{ "saved": true, "updated_at_ms": 1766724000000 }`,
  },
  {
    method: "POST",
    path: "/api/v1/sync/push",
    auth: "Bearer JWT",
    desc: "Idempotent batch mutation push with Zod validation & 3-way field merge",
    requestSample: `{
  "mutations": [
    {
      "mutation_id": "019412a8-7c10-7000-8000-112233445566",
      "entity_type": "hydration_log",
      "entity_id": "019412a8-7c00-7000-8000-abcdef123456",
      "op": "UPSERT",
      "base_version": 0,
      "payload": { "log_date": "2026-12-26", "amount_ml": 250, "logged_at_ms": 1766724000000 }
    }
  ]
}`,
    responseSample: `{
  "results": [
    {
      "mutation_id": "019412a8-7c10-7000-8000-112233445566",
      "status": "APPLIED",
      "version": 1,
      "server_seq": 419
    }
  ]
}`,
  },
  {
    method: "GET",
    path: "/api/v1/sync/pull",
    auth: "Bearer JWT",
    desc: "Monotonic cursor delta pull (?after_seq=N&limit=500), tombstones included",
    responseSample: `{
  "records": [
    {
      "entity_type": "hydration_log",
      "id": "019412a8-7c00-7000-8000-abcdef123456",
      "version": 1,
      "server_seq": 419,
      "deleted_at_ms": null,
      "payload": { "log_date": "2026-12-26", "amount_ml": 250, "logged_at_ms": 1766724000000 }
    }
  ],
  "last_seq": 419,
  "has_more": false
}`,
  },
  {
    method: "POST",
    path: "/api/v1/finance/ingest",
    auth: "Bearer JWT",
    desc: "Ingests bank/UPI transaction alerts or CSV rows into integer-paise ledger",
    requestSample: `{
  "source": "GMAIL_OAUTH",
  "rawText": "Rs. 320.00 debited via UPI to THIRD WAVE COFFEE",
  "externalId": "msg_1940f92a"
}`,
    responseSample: `{
  "status": "INGESTED",
  "amount_paise": -32000,
  "deduped": false
}`,
  },
];

export interface EnvVarDoc {
  name: string;
  required: "Prod Required" | "Optional";
  defaultVal: string;
  purpose: string;
}

export const ENV_VARS_CATALOG: EnvVarDoc[] = [
  {
    name: "SPINE_DB_MODE",
    required: "Optional",
    defaultVal: "sqlite (postgres in Docker)",
    purpose: "Selects server storage adapter: built-in node:sqlite or PostgreSQL 16 via pg.",
  },
  {
    name: "DATABASE_URL",
    required: "Prod Required",
    defaultVal: "postgres://spine:...@root-postgres:5432/spine",
    purpose: "PostgreSQL 16 connection URI when SPINE_DB_MODE=postgres.",
  },
  {
    name: "SPINE_JWT_SECRET",
    required: "Prod Required",
    defaultVal: "Fails closed in prod",
    purpose: "HMAC secret (≥32 chars, non-dev_ prefix) signing access tokens.",
  },
  {
    name: "SPINE_SERVER_MASTER_KEY",
    required: "Prod Required",
    defaultVal: "Fails closed in prod",
    purpose: "Wraps server-side TOTP secrets & OAuth refresh tokens (never touches Vault DEK).",
  },
  {
    name: "SPINE_PASSWORD_PEPPER",
    required: "Prod Required",
    defaultVal: "Fails closed in prod",
    purpose: "Server-only secret mixed into Argon2id account password verification.",
  },
  {
    name: "SPINE_CORS_ORIGINS",
    required: "Optional",
    defaultVal: '"" (deny all cross-origin)',
    purpose: "Comma-separated browser origin allow-list. Wildcard '*' is stripped automatically.",
  },
  {
    name: "SPINE_TRUST_PROXY",
    required: "Optional",
    defaultVal: "1 in Docker, 0 local",
    purpose: "Honors X-Forwarded-For / X-Real-IP in the token-bucket rate limiter.",
  },
  {
    name: "SPINE_REQUEST_LOG",
    required: "Optional",
    defaultVal: "1",
    purpose: "Prints one structured stdout log line per request (query string redacted).",
  },
  {
    name: "GMAIL_CLIENT_ID / SECRET",
    required: "Optional",
    defaultVal: '""',
    purpose: "Google OAuth2 credentials for Gmail bank/UPI transaction polling.",
  },
  {
    name: "GMAIL_FINANCE_QUERY",
    required: "Optional",
    defaultVal: "(debited OR credited OR UPI...) newer_than:7d",
    purpose: "Gmail search filter polled every GMAIL_POLL_INTERVAL_MS (180000 ms).",
  },
  {
    name: "SPINE_GCAL_TIMEZONE",
    required: "Optional",
    defaultVal: "Asia/Kolkata",
    purpose: "IANA timezone for Google Calendar two-way event normalization.",
  },
  {
    name: "MAC_DAEMON_DB_PATH",
    required: "Optional",
    defaultVal: "~/.spine-mac-daemon/state.db",
    purpose: "Standalone SQLite WAL state path for the decoupled Remote Mac daemon.",
  },
];

export interface GlossaryItemDoc {
  term: string;
  avoid: string;
  definition: string;
}

export const GLOSSARY_CATALOG: GlossaryItemDoc[] = [
  {
    term: "Owner",
    avoid: "Tenant, workspace admin, org user",
    definition: "The single user who owns and self-hosts a Spine server instance.",
  },
  {
    term: "Local-Only Mode",
    avoid: "Guest mode, demo mode",
    definition:
      "First-run mode storing all records in local SQLite without a server, migrating cleanly into the sync outbox later.",
  },
  {
    term: "DEK (Data Encryption Key)",
    avoid: "Account password key, session secret",
    definition:
      "Symmetric 256-bit AES-256-GCM key encrypting Vault items and encrypted Journal entries, wrapped by Master Password and Vault Recovery Key.",
  },
  {
    term: "Vault Recovery Key",
    avoid: "Account backup codes",
    definition:
      "Offline 24-word secret that independently unwraps the DEK if the Master Password is forgotten.",
  },
  {
    term: "Account Backup Codes",
    avoid: "Recovery phrase, vault recovery",
    definition:
      "Eight single-use Argon2id-hashed codes for bypassing account 2FA lockout (separate from Vault Recovery Key).",
  },
  {
    term: "Blocking Alert",
    avoid: "Push notification, toast, reminder",
    definition:
      "An alert wired to the Action Gate that cannot be dismissed until its required action is verified complete or overridden.",
  },
  {
    term: "Action Gate",
    avoid: "Paywall, lock screen",
    definition:
      "The full-screen non-dismissible enforcement shield (in-app Modal + Android WindowManager TYPE_ACCESSIBILITY_OVERLAY).",
  },
  {
    term: "Safety Whitelist",
    avoid: "Default allowlist",
    definition:
      "Untouchable essential apps (Dialer, UPI/Banking, Maps, Camera, Emergency SOS) that no Action Gate or Blocker rule can ever block.",
  },
  {
    term: "Paise",
    avoid: "Float rupee, decimal currency",
    definition:
      "Canonical integer unit (1 INR = 100 paise) used for every stored monetary amount in Spine's double-entry ledger.",
  },
  {
    term: "Live Surface",
    avoid: "Notification banner, status bar widget",
    definition:
      "OS real-time capsule (iOS Dynamic Island, Android 16 ProgressStyle / OnePlus Live Alerts) reserved strictly for HARD_BLOCK gates and Focus timers.",
  },
];
