"use client";

import { AnimatePresence, motion } from "framer-motion";
import {
  BookOpen,
  Briefcase,
  CalendarDays,
  Contact,
  CreditCard,
  Flame,
  HeartPulse,
  Inbox,
  KeyRound,
  ListChecks,
  type LucideIcon,
  Monitor,
  MonitorSmartphone,
  NotebookPen,
  Settings2,
  Timer,
  Wallet,
  Workflow,
} from "lucide-react";
import { useState } from "react";

type Category =
  | "All"
  | "Execution"
  | "Finance"
  | "Knowledge & Vault"
  | "Health & Discipline"
  | "Systems";

interface SpineModule {
  id: string;
  name: string;
  category: Exclude<Category, "All">;
  detail: string;
}

const MODULES: SpineModule[] = [
  {
    id: "inbox",
    name: "Universal Inbox",
    category: "Execution",
    detail: "Offline capture queue with one-tap routing across all modules.",
  },
  {
    id: "tasks",
    name: "Tasks & Projects",
    category: "Execution",
    detail: "Hierarchical checklists, deadlines, and priority triage.",
  },
  {
    id: "calendar",
    name: "Calendar & Goals",
    category: "Execution",
    detail: "Two-way Google Calendar sync with milestone tracking.",
  },
  {
    id: "finance",
    name: "INR Ledger",
    category: "Finance",
    detail: "Double-entry accounts stored strictly as integer paise.",
  },
  {
    id: "budgets",
    name: "Budgets & Cards",
    category: "Finance",
    detail: "Credit card billing cycles, limits, and Gmail UPI alert parsing.",
  },
  {
    id: "vault",
    name: "Zero-Knowledge Vault",
    category: "Knowledge & Vault",
    detail: "Argon2id + AES-256-GCM passwords, TOTP, and recovery keys.",
  },
  {
    id: "journal",
    name: "Encrypted Journal",
    category: "Knowledge & Vault",
    detail: "Client-encrypted daily reflections excluded from FTS5.",
  },
  {
    id: "knowledge",
    name: "Knowledge Base",
    category: "Knowledge & Vault",
    detail: "Bidirectional wikilinks, version snapshots, and flashcards.",
  },
  {
    id: "habits",
    name: "Habits & Streaks",
    category: "Health & Discipline",
    detail: "Daily check-ins, streak counters, and consistency heatmaps.",
  },
  {
    id: "focus",
    name: "Focus & Blocking Gate",
    category: "Health & Discipline",
    detail: "Pomodoro timers with 5-app Safety Whitelist enforcement.",
  },
  {
    id: "wellbeing",
    name: "Digital Wellbeing",
    category: "Health & Discipline",
    detail: "Screen discipline metrics and distraction gate rules.",
  },
  {
    id: "health",
    name: "Health & Workouts",
    category: "Health & Discipline",
    detail: "Weight, hydration, macros, sleep logs, and workout sets.",
  },
  {
    id: "jobs",
    name: "Job CRM",
    category: "Execution",
    detail: "Application pipeline stages, interviews, and follow-up nudges.",
  },
  {
    id: "contacts",
    name: "Contacts & Cadence",
    category: "Execution",
    detail: "Personal CRM with keep-in-touch reminders.",
  },
  {
    id: "automation",
    name: "TCA Automation",
    category: "Systems",
    detail: "Deterministic Trigger-Condition-Action rules in SQLite.",
  },
  {
    id: "mac-pilot",
    name: "Remote Mac Pilot",
    category: "Systems",
    detail: "Optional LAN/Tailscale sessions decoupled from Vault.",
  },
  {
    id: "backup",
    name: "Backup & Theme Studio",
    category: "Systems",
    detail: "20 open-source themes and portable .spinebackup archives.",
  },
];

const MODULE_ICONS: Record<string, LucideIcon> = {
  inbox: Inbox,
  tasks: ListChecks,
  calendar: CalendarDays,
  finance: Wallet,
  budgets: CreditCard,
  vault: KeyRound,
  journal: NotebookPen,
  knowledge: BookOpen,
  habits: Flame,
  focus: Timer,
  wellbeing: MonitorSmartphone,
  health: HeartPulse,
  jobs: Briefcase,
  contacts: Contact,
  automation: Workflow,
  "mac-pilot": Monitor,
  backup: Settings2,
};

const CATEGORIES: Category[] = [
  "All",
  "Execution",
  "Finance",
  "Knowledge & Vault",
  "Health & Discipline",
  "Systems",
];

export function ModulesExplorer() {
  const [filter, setFilter] = useState<Category>("All");

  const visible = filter === "All" ? MODULES : MODULES.filter((m) => m.category === filter);

  return (
    <section id="modules" className="section">
      <div className="container">
        <motion.div
          className="section-head"
          transition={{ duration: 0.45, ease: [0.22, 1, 0.36, 1] }}
        >
          <span className="mono-kicker">03 · 17 PERSONAL OS MODULES</span>
          <h2 className="section-title">
            One local database. <span className="muted-inline">Zero fragmented subscriptions.</span>
          </h2>
          <p className="section-lead">
            Every module shares one SQLite WAL store, one FTS5 search index, and one atomic delta
            sync outbox.
          </p>
        </motion.div>

        <div className="filter-bar" role="tablist" aria-label="Filter Spine modules">
          {CATEGORIES.map((cat) => {
            const active = filter === cat;
            return (
              <button
                key={cat}
                type="button"
                role="tab"
                aria-selected={active}
                onClick={() => setFilter(cat)}
                className={`filter-tab ${active ? "is-active" : ""}`}
              >
                {active && (
                  <motion.span
                    layoutId="module-filter-pill"
                    className="filter-tab__bg"
                    transition={{ type: "spring", stiffness: 420, damping: 32 }}
                  />
                )}
                <span>{cat === "All" ? "All 17" : cat}</span>
              </button>
            );
          })}
        </div>

        <motion.div layout className="modules-grid" data-ui="module-directory">
          <AnimatePresence mode="popLayout">
            {visible.map((mod) => (
              <motion.article
                key={mod.id}
                layout
                animate={{ opacity: 1, scale: 1 }}
                exit={{ opacity: 0, scale: 0.96 }}
                transition={{ duration: 0.22 }}
                whileHover={{ y: -2 }}
                className="module-card"
              >
                <span className="module-card__icon" aria-hidden="true">
                  {(() => {
                    const Icon = MODULE_ICONS[mod.id] ?? BookOpen;
                    return <Icon size={17} strokeWidth={1.8} />;
                  })()}
                </span>
                <span className="module-card__cat">{mod.category}</span>
                <h3>{mod.name}</h3>
                <p>{mod.detail}</p>
              </motion.article>
            ))}
          </AnimatePresence>
        </motion.div>
      </div>
    </section>
  );
}
