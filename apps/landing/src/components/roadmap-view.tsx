"use client";

import { AnimatePresence, motion } from "framer-motion";
import { useState } from "react";

type RoadmapStatus = "All" | "Shipped" | "Partial" | "Planned";

interface MilestoneSeries {
  series: string;
  title: string;
  status: Exclude<RoadmapStatus, "All">;
  slices: string[];
}

const MILESTONES: MilestoneSeries[] = [
  {
    series: "SPINE-0.1.x",
    title: "Core Foundation, Auth, Sync & OS Backbone",
    status: "Shipped",
    slices: [
      "0.1.0: Monorepo skeleton, Makefile, Docker Compose, CI harness",
      "0.1.1: SQLite WAL + FTS5 engine, migrations, local_sync_outbox",
      "0.1.2: Idempotent /sync/push + cursor /sync/pull delta protocol",
      "0.1.3: Dual-layer Argon2id + TOTP auth & 24-word Vault Recovery Key",
      "0.1.4–0.1.6: Universal Inbox, entity_links, TCA automation, Blocking Alerts",
    ],
  },
  {
    series: "SPINE-0.2.x",
    title: "Zero-Knowledge Vault & Watchtower",
    status: "Shipped",
    slices: [
      "0.2.0–0.2.1: Argon2id + AES-256-GCM Vault, logins, cards, bank/UPI, identities",
      "0.2.2–0.2.3: TOTP 2FA authenticator, passkeys storage, SSH/env dev secrets, 1 MiB chunked attachments",
      "0.2.4–0.2.6: Personal document expiry tracking, Watchtower 0–100 audits, Travel Mode, Emergency Kit PDF",
    ],
  },
  {
    series: "SPINE-0.3.x",
    title: "INR Double-Entry Finance Tracker",
    status: "Shipped",
    slices: [
      "0.3.0–0.3.2: Integer-paise ledger, Gmail OAuth2 worker, HDFC/SBI/ICICI/GPay parser, CSV & PDF import",
      "0.3.3–0.3.6: Auto-categorization, Daily Safe-to-Spend, Credit Card & EMI trackers, IOUs",
    ],
  },
  {
    series: "SPINE-0.4.x",
    title: "Habits, Focus & Digital Wellbeing",
    status: "Shipped",
    slices: [
      "0.4.0–0.4.1: Habit engine, 52-week heatmaps, 7-day backfill, Skip/Grace days",
      "0.4.2–0.4.4: Deep-work Focus timer, Allowlist App Blocker, Reels/Shorts & NSFW DNS/keyword blockers",
    ],
  },
  {
    series: "SPINE-0.5.x",
    title: "Tasks, Projects, Calendar & Goals",
    status: "Shipped",
    slices: [
      "0.5.0–0.5.1: Tasks CRUD, NLP quick-add, Kanban Projects, smart filters, overdue rollover",
      "0.5.2–0.5.4: Two-way Google Calendar sync, drag time-blocking, .ics export, cross-module Goals",
    ],
  },
  {
    series: "SPINE-0.6.x",
    title: "Knowledge Base & Encrypted Daily Journal",
    status: "Shipped",
    slices: [
      "0.6.0–0.6.2: Nested folders, Markdown/LaTeX/Mermaid, [[wiki-links]], backlinks, FTS5, version snapshots",
      "0.6.3–0.6.4: Reading queue & flashcards, AES-256-GCM encrypted Daily Journal",
    ],
  },
  {
    series: "SPINE-0.7.x – 0.9.x",
    title: "Health, Job/Personal CRM, Reviews & Hardening",
    status: "Shipped",
    slices: [
      "0.7.x: Workouts, nutrition/My Meals, hydration (+250 ml), 0–100 Sleep Quality Score",
      "0.8.x: Job CRM Kanban, manual Email follow-ups, Personal CRM, Weekly/Monthly/Yearly Reviews",
      "0.9.x: Floating Bottom Dock, Theme Studio, .spinebackup disaster recovery, low-RAM <600 MB audit",
    ],
  },
  {
    series: "SPINE-1.0.x – 1.3.x",
    title: "v1 Mobile Release, Autofill, Widgets & Deep OS Blocking",
    status: "Shipped",
    slices: [
      "1.0.x: Android APK v1.0.0 (build 18), bootstrap QR CLI, automated nightly DB backups",
      "1.1.x: Android Autofill Service, OS Share Sheet, 4 Quick Settings Tiles",
      "1.2.x: Home/lock-screen widgets & ongoing Live Surface countdown notifications",
      "1.3.x: Android Accessibility/Overlay/VPN DNS blocker & Device Admin anti-tamper guard",
    ],
  },
  {
    series: "SPINE-2.0.x",
    title: "Responsive Web App",
    status: "Partial",
    slices: [
      "2.0.0–2.0.3: IndexedDB SpineWebStore + delta sync + Editorial Monochrome shell in apps/web",
      "Remaining: WebCrypto/WASM Vault unlock, full Kanban, Calendar, and remaining module UIs",
    ],
  },
  {
    series: "SPINE-2.1.x – 2.2.x",
    title: "Tauri Desktop Suite & Browser Extensions",
    status: "Planned",
    slices: [
      "2.1.x: Tauri desktop app (Cmd+Space quick capture, backlink graph, bulk statement importer, desktop blocker)",
      "2.2.x: Chrome/Brave/Firefox/Safari Vault autofill & clipper extensions + hardened browser shell",
    ],
  },
  {
    series: "SPINE-3.0.x – 3.2.x",
    title: "Opt-In AI Copilot, Webhooks & Wearables",
    status: "Planned",
    slices: [
      "3.0.x: SpineAiGateway & Zero-Knowledge Firewall implemented in @spine/core; BYOK/Ollama RAG UI planned",
      "3.1.x: Signed inbound/outbound webhooks, Telegram/Discord capture, GitHub & RSS ingestion",
      "3.2.x: Health Connect / HealthKit bridge & Wear OS / watchOS companion",
    ],
  },
];

const FILTERS: RoadmapStatus[] = ["All", "Shipped", "Partial", "Planned"];

export function RoadmapView() {
  const [filter, setFilter] = useState<RoadmapStatus>("All");
  const visible = filter === "All" ? MILESTONES : MILESTONES.filter((m) => m.status === filter);

  return (
    <div className="container subpage-wrap">
      <motion.div
        className="page-hero"
        initial={{ opacity: 0, y: 16 }}
        animate={{ opacity: 1, y: 0 }}
        transition={{ duration: 0.45, ease: [0.22, 1, 0.36, 1] }}
      >
        <span className="mono-kicker">LOCKSTEP SEMVER · 04-ROADMAP-SLICES</span>
        <h1 className="page-title">Release Roadmap</h1>
        <p className="page-lead">
          Vertical build-out from <code>SPINE-0.1.0</code> through the shipped Android{" "}
          <code>v1.0.0</code> milestone and upcoming Web, Tauri Desktop, and opt-in AI layers.
        </p>
      </motion.div>

      <div className="filter-bar" role="tablist" aria-label="Filter roadmap milestones">
        {FILTERS.map((f) => {
          const active = filter === f;
          return (
            <button
              key={f}
              type="button"
              role="tab"
              aria-selected={active}
              onClick={() => setFilter(f)}
              className={`filter-tab ${active ? "is-active" : ""}`}
            >
              {active && (
                <motion.span
                  layoutId="rm-filter"
                  className="filter-tab__bg"
                  transition={{ type: "spring", stiffness: 420, damping: 32 }}
                />
              )}
              <span>{f}</span>
            </button>
          );
        })}
      </div>

      <motion.div layout className="roadmap-list">
        <AnimatePresence mode="popLayout">
          {visible.map((item) => (
            <motion.article
              key={item.series}
              layout
              initial={{ opacity: 0, y: 12 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0, scale: 0.98 }}
              transition={{ duration: 0.22 }}
              className="roadmap-card"
            >
              <div className="roadmap-card__head">
                <div>
                  <span className="roadmap-card__series">{item.series}</span>
                  <h2>{item.title}</h2>
                </div>
                <span className={`status-badge is-${item.status.toLowerCase()}`}>
                  {item.status}
                </span>
              </div>
              <ul className="roadmap-card__slices">
                {item.slices.map((s) => (
                  <li key={s}>{s}</li>
                ))}
              </ul>
            </motion.article>
          ))}
        </AnimatePresence>
      </motion.div>
    </div>
  );
}
