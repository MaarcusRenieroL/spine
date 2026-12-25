"use client";

import { AnimatePresence, motion } from "framer-motion";
import { ArrowRight, Plus, RefreshCw, Wifi, WifiOff } from "lucide-react";
import { useEffect, useState } from "react";

interface OutboxMutation {
  id: string;
  table: string;
  summary: string;
  status: "queued" | "synced";
}

const SEED_MUTATIONS = [
  { table: "ledger_entries", summary: "INSERT 48,000 paise (HDFC UPI)" },
  { table: "journal_entries", summary: "UPSERT ciphertext (AES-256-GCM)" },
  { table: "task_items", summary: "COMPLETE Rotate Postgres key" },
  { table: "habit_logs", summary: "INCREMENT 14d reading streak" },
];

export function InteractiveArchitecture() {
  const [online, setOnline] = useState(true);
  const [queue, setQueue] = useState<OutboxMutation[]>([
    {
      id: "m-1",
      table: "ledger_entries",
      summary: "INSERT 48,000 paise (HDFC UPI)",
      status: "synced",
    },
    {
      id: "m-2",
      table: "vault_items",
      summary: "UPSERT ciphertext (Argon2id DEK)",
      status: "synced",
    },
  ]);
  const [seedIdx, setSeedIdx] = useState(2);

  useEffect(() => {
    if (!online) return;
    const hasQueued = queue.some((m) => m.status === "queued");
    if (!hasQueued) return;
    const t = window.setTimeout(() => {
      setQueue((prev) => prev.map((m) => ({ ...m, status: "synced" })));
    }, 650);
    return () => window.clearTimeout(t);
  }, [online, queue]);

  const writeMutation = () => {
    const sample = SEED_MUTATIONS[seedIdx % SEED_MUTATIONS.length];
    setSeedIdx((i) => i + 1);
    const next: OutboxMutation = {
      id: `m-${Date.now()}`,
      table: sample.table,
      summary: sample.summary,
      status: online ? "queued" : "queued",
    };
    setQueue((prev) => [next, ...prev.slice(0, 3)]);
  };

  const queuedCount = queue.filter((m) => m.status === "queued").length;

  return (
    <section id="architecture" className="section">
      <div className="container">
        <motion.div
          className="section-head"
          initial={{ opacity: 0, y: 18 }}
          whileInView={{ opacity: 1, y: 0 }}
          viewport={{ once: true, margin: "-80px" }}
          transition={{ duration: 0.45, ease: [0.22, 1, 0.36, 1] }}
        >
          <span className="mono-kicker">01 · LOCAL-FIRST ARCHITECTURE</span>
          <h2 className="section-title">
            Zero-latency SQLite WAL.{" "}
            <span className="muted-inline">Delta syncs to Postgres 16 when reachable.</span>
          </h2>
          <p className="section-lead">
            Every write commits to local SQLite on Android in 0 ms and queues in{" "}
            <code>local_sync_outbox</code>. Toggle network state below to test offline capture and
            Tailscale delta flush.
          </p>
        </motion.div>

        <div className="arch-card">
          <div className="arch-controls">
            <div className="arch-controls__left">
              <button
                type="button"
                onClick={() => setOnline((v) => !v)}
                className={`status-toggle ${online ? "is-online" : "is-offline"}`}
              >
                {online ? <Wifi size={15} /> : <WifiOff size={15} />}
                <span>{online ? "Tailscale Connected" : "Airplane Mode (Offline)"}</span>
              </button>
              <span className="arch-queue-pill tabular-nums">
                {queuedCount === 0 ? "Outbox flushed" : `${queuedCount} queued in outbox`}
              </span>
            </div>

            <motion.button
              type="button"
              whileHover={{ y: -1 }}
              whileTap={{ scale: 0.97 }}
              onClick={writeMutation}
              className="btn btn-primary btn-sm"
            >
              <Plus size={15} />
              Write local mutation
            </motion.button>
          </div>

          {/* Pipeline visualizer */}
          <div className="arch-pipeline">
            <div className="arch-node">
              <div className="arch-node__icon">
                <img
                  src="/assets/icons/android.svg"
                  alt="Android"
                  width={26}
                  height={26}
                  loading="lazy"
                />
              </div>
              <div className="arch-node__body">
                <strong>Android SQLite WAL</strong>
                <span>0 ms local read / write + FTS5</span>
              </div>
            </div>

            <div className="arch-connector" aria-hidden="true">
              <span className="arch-connector__line" />
              <motion.span
                className="arch-connector__pulse"
                animate={{ x: ["0%", "100%"], opacity: [0, 1, 0] }}
                transition={{ duration: 1.4, repeat: Number.POSITIVE_INFINITY, ease: "linear" }}
              />
              <ArrowRight size={14} className="arch-connector__arrow" />
            </div>

            <div className="arch-node">
              <div className="arch-node__icon">
                <img
                  src="/assets/icons/sqlite.svg"
                  alt="SQLite"
                  width={26}
                  height={26}
                  loading="lazy"
                />
              </div>
              <div className="arch-node__body">
                <strong>local_sync_outbox</strong>
                <span>Atomic batch queue · 3-way merge</span>
              </div>
            </div>

            <div className="arch-connector" aria-hidden="true">
              <span className={`arch-connector__line ${!online ? "is-paused" : ""}`} />
              {online && (
                <motion.span
                  className="arch-connector__pulse"
                  animate={{ x: ["0%", "100%"], opacity: [0, 1, 0] }}
                  transition={{
                    duration: 1.4,
                    delay: 0.45,
                    repeat: Number.POSITIVE_INFINITY,
                    ease: "linear",
                  }}
                />
              )}
              <RefreshCw
                size={13}
                className={`arch-connector__arrow ${online ? "spin-slow" : ""}`}
              />
            </div>

            <div className={`arch-node ${!online ? "is-dimmed" : ""}`}>
              <div className="arch-node__icon arch-node__icon--pair">
                <img
                  src="/assets/icons/tailscale.svg"
                  alt="Tailscale"
                  width={22}
                  height={22}
                  loading="lazy"
                />
                <img
                  src="/assets/icons/postgres.svg"
                  alt="Postgres 16"
                  width={22}
                  height={22}
                  loading="lazy"
                />
              </div>
              <div className="arch-node__body">
                <strong>Hono + Postgres 16</strong>
                <span>{online ? "Idempotent push over Tailscale" : "Waiting for connection"}</span>
              </div>
            </div>
          </div>

          {/* Live outbox log */}
          <div className="arch-log">
            <div className="arch-log__head">
              <span>local_sync_outbox</span>
              <span>Target: self-hosted Postgres 16</span>
            </div>
            <div className="arch-log__rows">
              <AnimatePresence initial={false}>
                {queue.map((item) => (
                  <motion.div
                    key={item.id}
                    layout
                    initial={{ opacity: 0, y: -8 }}
                    animate={{ opacity: 1, y: 0 }}
                    exit={{ opacity: 0 }}
                    transition={{ duration: 0.22 }}
                    className="arch-log__row"
                  >
                    <code className="arch-log__table">{item.table}</code>
                    <span className="arch-log__summary">{item.summary}</span>
                    <span
                      className={`arch-log__badge ${item.status === "synced" ? "is-synced" : "is-queued"}`}
                    >
                      {item.status === "synced" ? "Synced" : "Queued"}
                    </span>
                  </motion.div>
                ))}
              </AnimatePresence>
            </div>
          </div>

          {/* Connected ecosystem strip */}
          <div className="arch-ecosystem">
            <span className="mono-kicker">INTEGRATIONS &amp; STACK</span>
            <div className="arch-ecosystem__icons">
              {[
                { name: "Android", src: "/assets/icons/android.svg" },
                { name: "SQLite", src: "/assets/icons/sqlite.svg" },
                { name: "Postgres 16", src: "/assets/icons/postgres.svg" },
                { name: "Tailscale", src: "/assets/icons/tailscale.svg" },
                { name: "Docker", src: "/assets/icons/docker.svg" },
                { name: "Gmail", src: "/assets/icons/gmail.svg" },
                { name: "Google Calendar", src: "/assets/icons/google-calendar.svg" },
              ].map((tool) => (
                <div key={tool.name} className="eco-chip">
                  <img src={tool.src} alt={tool.name} width={18} height={18} loading="lazy" />
                  <span>{tool.name}</span>
                </div>
              ))}
            </div>
          </div>
        </div>
      </div>
    </section>
  );
}
