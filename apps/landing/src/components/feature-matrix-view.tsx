"use client";

import { AnimatePresence, motion } from "framer-motion";
import { Search } from "lucide-react";
import { useState } from "react";

type MatrixGroup = "All" | "Platform Core" | "Domain Modules" | "Surfaces & Deferred";
type MatrixStatus = "All" | "Shipped" | "Partial" | "Planned";

interface MatrixEntry {
  id: string;
  num: string;
  name: string;
  group: Exclude<MatrixGroup, "All">;
  status: Exclude<MatrixStatus, "All">;
  slice: string;
  capabilities: string[];
  notes?: string;
}

const MATRIX_ENTRIES: MatrixEntry[] = [
  {
    id: "identity",
    num: "01",
    name: "Identity, Security & Offline Sync",
    group: "Platform Core",
    status: "Shipped",
    slice: "SPINE-0.1.0–0.1.3",
    capabilities: [
      "Dual-layer auth (Argon2id + TOTP + 8 backup codes vs. Vault Master Password)",
      "Biometric unlock + 24-word Vault Recovery Key",
      "Offline SQLite WAL + FTS5 + atomic local_sync_outbox",
      "Delta push/pull with 3-way field merges, tombstones, and .spinebackup archive",
    ],
  },
  {
    id: "inbox",
    num: "02",
    name: "Unified Dashboard (Today) & Universal Inbox",
    group: "Platform Core",
    status: "Shipped",
    slice: "SPINE-0.1.4",
    capabilities: [
      "Single daily command center (calendar, tasks, habits, bills/EMIs, blocking alerts)",
      "2-second Universal Inbox text & link capture with 1-tap triage",
      "Android OS Share Sheet & Quick Settings Tile capture",
    ],
    notes: "Photo/voice inbox capture deferred.",
  },
  {
    id: "automation",
    num: "03",
    name: "Cross-Module Links & Internal Automation",
    group: "Platform Core",
    status: "Shipped",
    slice: "SPINE-0.1.5",
    capabilities: [
      "Universal entity_links graph across all 17 modules",
      "Deterministic Trigger -> Condition -> Action workflow builder",
      "Runs 100% offline in SQLite without external webhooks or LLM keys",
    ],
    notes: "External webhooks deferred to SPINE-3.1.x.",
  },
  {
    id: "blocking",
    num: "04",
    name: "Blocking Alerts & Enforced Action Gate",
    group: "Platform Core",
    status: "Shipped",
    slice: "SPINE-0.1.6 / 1.3.x",
    capabilities: [
      "Non-dismissible full-screen gate until linked entity reaches terminal state",
      "Android Accessibility + Overlay + UsageStats hard-lock",
      "High-friction emergency override & untouchable 5-app Safety Whitelist",
    ],
    notes: "iOS FamilyControls distribution entitlement requires Apple Developer approval.",
  },
  {
    id: "vault",
    num: "05",
    name: "Vault (Passwords, Secrets & Documents)",
    group: "Domain Modules",
    status: "Shipped",
    slice: "SPINE-0.2.x / 1.1.0",
    capabilities: [
      "Zero-knowledge Argon2id + AES-256-GCM encryption on device",
      "Logins, TOTP 2FA authenticator, passkeys storage, cards, bank accounts, SSH/env secrets",
      "Personal Documents expiry tracking, Watchtower 0–100 audits, HIBP k-anonymity",
      "Chunked AES-256-GCM file attachments, Travel Mode, Emergency Kit PDF, 1-click import",
    ],
    notes: "Masked email aliases deferred; native passkey credential provider UI deferred.",
  },
  {
    id: "finance",
    num: "06",
    name: "INR Double-Entry Finance Tracker",
    group: "Domain Modules",
    status: "Shipped",
    slice: "SPINE-0.3.x",
    capabilities: [
      "Double-entry integer paise ledger (never floating-point)",
      "Accounts (Bank, UPI, Cash in Hand, Credit Cards, Loans), Budgets, Subscriptions, IOUs",
      "Gmail OAuth2 polling worker + HDFC/Canara/SBI/ICICI/GPay parser + CSV/PDF import",
      "Daily Safe-to-Spend engine & CC/EMI due-date Blocking Alerts",
    ],
  },
  {
    id: "tasks",
    num: "07",
    name: "Tasks & Projects",
    group: "Domain Modules",
    status: "Shipped",
    slice: "SPINE-0.5.0–0.5.1",
    capabilities: [
      "Markdown tasks, P1–P4, subtasks, flexible recurrence, NLP quick-add, Blocking flag",
      "Projects with List & Kanban Board views, % complete rollup, dependencies",
      "Today/Upcoming/Inbox smart filters, templates, and overdue rollover",
    ],
  },
  {
    id: "calendar",
    num: "08",
    name: "Calendar & Time-Blocking",
    group: "Domain Modules",
    status: "Shipped",
    slice: "SPINE-0.5.2–0.5.3",
    capabilities: [
      "Offline-first SQLite calendar with two-way Google Calendar syncToken OAuth2",
      "Day, 3-Day, Week, Month, and Agenda views",
      "Native task time-blocking, module overlays, day templates, and .ics import/share",
    ],
  },
  {
    id: "goals",
    num: "09",
    name: "Goals & Milestones",
    group: "Domain Modules",
    status: "Shipped",
    slice: "SPINE-0.5.4",
    capabilities: [
      "Milestone, Numeric/Metric, and Habit-linked goals",
      "Auto-updated progress from Finance, Tasks, Job CRM, and Health",
      "Pace indicator, weekly check-ins, Why & Anti-Goals",
    ],
  },
  {
    id: "habits",
    num: "10",
    name: "Habits",
    group: "Domain Modules",
    status: "Shipped",
    slice: "SPINE-0.4.0–0.4.1",
    capabilities: [
      "Daily, X/week, Weekdays, and Quit/Avoid habits with relapse/trigger logs",
      "365-day 52-week heatmaps, 7-day backfill strip, and explicit Skip/Grace days",
      "Morning/Afternoon/Evening routines and cutoff Blocking Alerts",
    ],
  },
  {
    id: "focus",
    num: "11",
    name: "Focus, Time Tracker & Digital Wellbeing",
    group: "Domain Modules",
    status: "Shipped",
    slice: "SPINE-0.4.2–0.4.4 / 1.3.x",
    capabilities: [
      "Allowlist (Default-Deny) App Blocker + Weekly Grace Allowance + Earn-to-Unlock",
      "Reels/Shorts view-detection blocker & counter",
      "On-device Local VPN/DNS NSFW filter + keyword blocker + Device Admin tamper guard",
      "Pomodoro/custom/stopwatch Focus Timer with Android live lock-screen countdown",
    ],
  },
  {
    id: "knowledge",
    num: "12",
    name: "Knowledge Base & Daily Journal",
    group: "Domain Modules",
    status: "Shipped",
    slice: "SPINE-0.6.x",
    capabilities: [
      "Nested folders, #tags, status pipeline, rich Markdown (LaTeX, Mermaid, callouts)",
      "[[Bi-directional wiki-links]], backlinks, transclusion, FTS5 search, version snapshots",
      "Bookmarks & Reading Queue with offline snapshot, highlights, and flashcards",
      "Date-anchored Daily Journal with mood/energy 1–5 and AES-256-GCM encryption",
    ],
  },
  {
    id: "health",
    num: "13",
    name: "Health & Fitness",
    group: "Domain Modules",
    status: "Shipped",
    slice: "SPINE-0.7.x",
    capabilities: [
      "Workout split templates, set/rep/weight/RPE logging, PR detection, rest timer",
      "Nutrition tracker with daily calorie/macro targets and 1-tap My Meals",
      "Smart hydration reminders (+250 ml / +500 ml) + 0–100 Sleep Quality Score",
      "Body weight 7-day moving average, measurements, and supplements checklist",
    ],
    notes: "Ships 24 curated exercises + 22 foods; external free-exercise-db & IFCT/USDA DBs open.",
  },
  {
    id: "jobs",
    num: "14",
    name: "Job Tracker (CRM)",
    group: "Domain Modules",
    status: "Shipped",
    slice: "SPINE-0.8.0",
    capabilities: [
      "Kanban/List pipeline (Wishlist to Offer/Rejected/Ghosted)",
      "Role/CTC/URL, offline JD snapshot, linked Vault resume, interview logs, funnel analytics",
    ],
  },
  {
    id: "email",
    num: "15",
    name: "Email Tracker & Follow-Ups",
    group: "Domain Modules",
    status: "Partial",
    slice: "SPINE-0.8.1",
    capabilities: ["Manual outreach logging with 'No reply in N days' auto-nudges and templates"],
    notes: "Shared Gmail/IMAP sync and custom-domain SMTP/pixel tracking deferred.",
  },
  {
    id: "contacts",
    num: "16",
    name: "Personal CRM / Contacts",
    group: "Domain Modules",
    status: "Shipped",
    slice: "SPINE-0.8.2",
    capabilities: [
      "People directory, interaction logs, 'keep in touch' nudges, birthday events",
      "Cross-module links to Finance IOUs, Job CRM, Email, and Knowledge Base",
    ],
  },
  {
    id: "reviews",
    num: "17",
    name: "Reviews & Analytics",
    group: "Domain Modules",
    status: "Shipped",
    slice: "SPINE-0.8.3",
    capabilities: [
      "Auto-generated Weekly, Monthly, and Yearly scorecards across all modules",
      "Saved into Knowledge Base -> Journal with optional Sunday Blocking Alert",
    ],
  },
  {
    id: "web-desktop",
    num: "18",
    name: "Responsive Web & Tauri Desktop Suite",
    group: "Surfaces & Deferred",
    status: "Partial",
    slice: "SPINE-2.0.x – 2.2.x",
    capabilities: [
      "Web shell with IndexedDB SpineWebStore, delta sync, Today, Finance, Tasks, Habits, Notes",
      "Planned: WebCrypto Vault unlock, Tauri Desktop (Cmd+Space launcher, local .md sync), Browser extensions",
    ],
  },
  {
    id: "ai-layer",
    num: "19",
    name: "Opt-In AI Copilot & Intelligence Layer",
    group: "Surfaces & Deferred",
    status: "Partial",
    slice: "SPINE-3.0.x",
    capabilities: [
      "SpineAiGateway & fail-closed assertZeroKnowledgeSafe firewall in @spine/core",
      "Planned: BYOK/Ollama RAG chat, natural-language capture, plain-English rule compiler",
    ],
    notes: "Vault & encrypted journal notes remain strictly off-limits to any AI provider.",
  },
  {
    id: "webhooks-wearables",
    num: "20",
    name: "External Webhooks & Wearables Ecosystem",
    group: "Surfaces & Deferred",
    status: "Planned",
    slice: "SPINE-3.1.x – 3.2.x",
    capabilities: [
      "Signed inbound/outbound webhooks, Telegram/Discord capture, GitHub & RSS ingestion",
      "Health Connect / HealthKit sync, Wear OS / watchOS companion, wrist TOTP",
    ],
  },
];

const GROUPS: MatrixGroup[] = ["All", "Platform Core", "Domain Modules", "Surfaces & Deferred"];
const STATUSES: MatrixStatus[] = ["All", "Shipped", "Partial", "Planned"];

export function FeatureMatrixView() {
  const [group, setGroup] = useState<MatrixGroup>("All");
  const [status, setStatus] = useState<MatrixStatus>("All");
  const [query, setQuery] = useState("");

  const q = query.trim().toLowerCase();
  const filtered = MATRIX_ENTRIES.filter((entry) => {
    if (group !== "All" && entry.group !== group) return false;
    if (status !== "All" && entry.status !== status) return false;
    if (!q) return true;
    return (
      entry.name.toLowerCase().includes(q) ||
      entry.slice.toLowerCase().includes(q) ||
      entry.capabilities.some((c) => c.toLowerCase().includes(q))
    );
  });

  return (
    <div className="container subpage-wrap">
      <motion.div
        className="page-hero"
        initial={{ opacity: 0, y: 16 }}
        animate={{ opacity: 1, y: 0 }}
        transition={{ duration: 0.45, ease: [0.22, 1, 0.36, 1] }}
      >
        <span className="mono-kicker">SPINE CAPABILITY SPECIFICATION · 05-FEATURE-MATRIX</span>
        <h1 className="page-title">Feature Matrix</h1>
        <p className="page-lead">
          Complete module-by-module breakdown of Spine&apos;s 4 Platform Core engines, 13 Domain
          Modules, and Ecosystem Surfaces — cross-referenced with real implementation status.
        </p>
      </motion.div>

      <div className="fm-toolbar">
        <div className="filter-bar" role="tablist" aria-label="Filter by group">
          {GROUPS.map((g) => {
            const active = group === g;
            return (
              <button
                key={g}
                type="button"
                role="tab"
                aria-selected={active}
                onClick={() => setGroup(g)}
                className={`filter-tab ${active ? "is-active" : ""}`}
              >
                {active && (
                  <motion.span
                    layoutId="fm-cat"
                    className="filter-tab__bg"
                    transition={{ type: "spring", stiffness: 420, damping: 32 }}
                  />
                )}
                <span>{g}</span>
              </button>
            );
          })}
        </div>

        <div className="fm-controls-right">
          <div className="fm-status-pills" aria-label="Filter by status">
            {STATUSES.map((s) => (
              <button
                key={s}
                type="button"
                onClick={() => setStatus(s)}
                className={`fm-status-btn ${status === s ? "is-active" : ""}`}
              >
                {s}
              </button>
            ))}
          </div>

          <label className="fm-search">
            <Search size={15} />
            <input
              type="search"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="Search modules or capabilities..."
              aria-label="Search feature matrix"
            />
          </label>
        </div>
      </div>

      <div className="fm-count mono-kicker">
        SHOWING {filtered.length} OF {MATRIX_ENTRIES.length} ENTRIES
      </div>

      <motion.div layout className="fm-grid">
        <AnimatePresence mode="popLayout">
          {filtered.map((item) => (
            <motion.article
              key={item.id}
              layout
              initial={{ opacity: 0, y: 12 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0, scale: 0.97 }}
              transition={{ duration: 0.22 }}
              className="fm-card"
            >
              <div className="fm-card__head">
                <div className="fm-card__meta">
                  <span className="fm-card__num">{item.num}</span>
                  <span className="mono-kicker">{item.group}</span>
                </div>
                <span className={`status-badge is-${item.status.toLowerCase()}`}>
                  {item.status}
                </span>
              </div>

              <h2 className="fm-card__title">{item.name}</h2>
              <div className="fm-card__slice">{item.slice}</div>

              <ul className="fm-card__list">
                {item.capabilities.map((cap) => (
                  <li key={cap}>{cap}</li>
                ))}
              </ul>

              {item.notes && <p className="fm-card__note">{item.notes}</p>}
            </motion.article>
          ))}
        </AnimatePresence>
      </motion.div>
    </div>
  );
}
