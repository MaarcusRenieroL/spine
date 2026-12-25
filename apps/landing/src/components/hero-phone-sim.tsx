"use client";

import { AnimatePresence, motion } from "framer-motion";
import {
  Check,
  Fingerprint,
  Inbox,
  IndianRupee,
  Lock,
  Plus,
  ShieldCheck,
  Timer,
  Unlock,
} from "lucide-react";
import { useEffect, useState } from "react";

type DockTab = "today" | "ledger" | "vault" | "focus";

interface InboxItem {
  id: string;
  module: string;
  title: string;
  meta: string;
  done: boolean;
}

const INITIAL_INBOX: InboxItem[] = [
  { id: "1", module: "INR", title: "HDFC UPI · Swiggy", meta: "48,000 paise", done: true },
  { id: "2", module: "Vault", title: "Rotate Postgres key", meta: "Argon2id DEK", done: false },
  { id: "3", module: "Notes", title: "SQLite WAL pragmas", meta: "FTS5 indexed", done: false },
  { id: "4", module: "Health", title: "Hydration & sleep", meta: "2,250 ml · 7h 40m", done: true },
];

interface LedgerEntry {
  id: string;
  label: string;
  paise: number;
  tag: string;
}

const INITIAL_LEDGER: LedgerEntry[] = [
  { id: "l1", label: "HDFC UPI · Swiggy", paise: -48000, tag: "Food" },
  { id: "l2", label: "Rent · Koramangala", paise: -2400000, tag: "Housing" },
  { id: "l3", label: "Monthly Salary", paise: 14928000, tag: "Income" },
];

function formatInrFromPaise(paise: number): string {
  const absRupees = Math.abs(paise) / 100;
  const formatted = absRupees.toLocaleString("en-IN", {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  });
  return `${paise < 0 ? "-" : ""}₹${formatted}`;
}

export function HeroPhoneSim() {
  const [tab, setTab] = useState<DockTab>("today");
  const [inbox, setInbox] = useState<InboxItem[]>(INITIAL_INBOX);
  const [ledger, setLedger] = useState<LedgerEntry[]>(INITIAL_LEDGER);
  const [vaultUnlocked, setVaultUnlocked] = useState(false);
  const [focusRunning, setFocusRunning] = useState(true);
  const [secondsLeft, setSecondsLeft] = useState(1499);

  useEffect(() => {
    if (!focusRunning) return;
    const id = window.setInterval(() => {
      setSecondsLeft((s) => (s > 0 ? s - 1 : 1499));
    }, 1000);
    return () => window.clearInterval(id);
  }, [focusRunning]);

  const triagedCount = inbox.filter((i) => i.done).length;
  const netPaise = ledger.reduce((acc, row) => acc + row.paise, 0);

  const toggleInbox = (id: string) => {
    setInbox((prev) => prev.map((item) => (item.id === id ? { ...item, done: !item.done } : item)));
  };

  const addSampleDebit = () => {
    setLedger((prev) => [
      {
        id: `l-${Date.now()}`,
        label: "UPI · Third Wave",
        paise: -32000,
        tag: "Coffee",
      },
      ...prev.slice(0, 3),
    ]);
  };

  const mins = String(Math.floor(secondsLeft / 60)).padStart(2, "0");
  const secs = String(secondsLeft % 60).padStart(2, "0");

  return (
    <motion.div
      className="phone-shell"
      initial={{ opacity: 0, y: 24, scale: 0.98 }}
      animate={{ opacity: 1, y: 0, scale: 1 }}
      transition={{ duration: 0.65, ease: [0.22, 1, 0.36, 1] }}
    >
      <div className="phone-bezel">
        {/* Top AppHeader */}
        <div className="phone-app-header">
          <div className="phone-app-header__left">
            <span className="phone-mark" aria-hidden="true">
              S
            </span>
            <span className="phone-route-title">
              {tab === "today" && "Today"}
              {tab === "ledger" && "INR Ledger"}
              {tab === "vault" && "Vault"}
              {tab === "focus" && "Focus Gate"}
            </span>
          </div>
          <div className="phone-sync-pill">
            <span className="sync-dot" aria-hidden="true" />
            <span>WAL · 0 ms</span>
          </div>
        </div>

        {/* High-contrast HeroBanner */}
        <div className="phone-hero-banner">
          <div className="phone-hero-banner__top">
            <div>
              <span className="phone-hero-banner__kicker">
                {tab === "today" && "UNIVERSAL INBOX"}
                {tab === "ledger" && "INTEGER PAISE LEDGER"}
                {tab === "vault" && "ARGON2ID + AES-256-GCM"}
                {tab === "focus" && "BLOCKING ACTION GATE"}
              </span>
              <div className="phone-hero-banner__title">
                {tab === "today" && `${triagedCount}/${inbox.length} triaged`}
                {tab === "ledger" && formatInrFromPaise(netPaise)}
                {tab === "vault" && (vaultUnlocked ? "DEK Unlocked" : "Ciphertext Locked")}
                {tab === "focus" && `${mins}:${secs}`}
              </div>
            </div>
            <span className="phone-hero-banner__pill">
              {tab === "today" && "Offline"}
              {tab === "ledger" && `${netPaise.toLocaleString("en-IN")} p`}
              {tab === "vault" && (vaultUnlocked ? "Biometric" : "Zero-Knowledge")}
              {tab === "focus" && (focusRunning ? "Active" : "Paused")}
            </span>
          </div>
          <div className="phone-hero-banner__divider" />
          <div className="phone-hero-banner__telemetry">
            <div>
              <span>Modules</span>
              <strong>17</strong>
            </div>
            <div>
              <span>Outbox</span>
              <strong>0 err</strong>
            </div>
            <div>
              <span>Whitelist</span>
              <strong>5 apps</strong>
            </div>
          </div>
        </div>

        {/* Screen body */}
        <div className="phone-screen-body">
          <AnimatePresence mode="wait">
            {tab === "today" && (
              <motion.div
                key="today"
                initial={{ opacity: 0, y: 8 }}
                animate={{ opacity: 1, y: 0 }}
                exit={{ opacity: 0, y: -8 }}
                transition={{ duration: 0.2 }}
                className="phone-list"
              >
                <div className="phone-list__hint">Tap an item to triage locally</div>
                {inbox.map((item) => (
                  <motion.button
                    key={item.id}
                    type="button"
                    layout
                    whileTap={{ scale: 0.98 }}
                    onClick={() => toggleInbox(item.id)}
                    className={`phone-row ${item.done ? "is-done" : ""}`}
                  >
                    <span className={`phone-check ${item.done ? "is-checked" : ""}`}>
                      {item.done && <Check size={12} strokeWidth={2.8} />}
                    </span>
                    <span className="phone-row__content">
                      <span className="phone-row__title">{item.title}</span>
                      <span className="phone-row__meta">
                        {item.module} · {item.meta}
                      </span>
                    </span>
                  </motion.button>
                ))}
              </motion.div>
            )}

            {tab === "ledger" && (
              <motion.div
                key="ledger"
                initial={{ opacity: 0, y: 8 }}
                animate={{ opacity: 1, y: 0 }}
                exit={{ opacity: 0, y: -8 }}
                transition={{ duration: 0.2 }}
                className="phone-list"
              >
                <div className="phone-ledger-head">
                  <span className="phone-list__hint">Stored strictly as integer paise</span>
                  <motion.button
                    type="button"
                    whileTap={{ scale: 0.96 }}
                    onClick={addSampleDebit}
                    className="phone-mini-btn"
                  >
                    <Plus size={12} />
                    Log ₹320 UPI
                  </motion.button>
                </div>
                {ledger.map((row) => (
                  <motion.div key={row.id} layout className="phone-row phone-row--static">
                    <span className="phone-row__content">
                      <span className="phone-row__title">{row.label}</span>
                      <span className="phone-row__meta">
                        {row.tag} · {row.paise.toLocaleString("en-IN")} paise
                      </span>
                    </span>
                    <span className="phone-row__amount tabular-nums">
                      {formatInrFromPaise(row.paise)}
                    </span>
                  </motion.div>
                ))}
              </motion.div>
            )}

            {tab === "vault" && (
              <motion.div
                key="vault"
                initial={{ opacity: 0, y: 8 }}
                animate={{ opacity: 1, y: 0 }}
                exit={{ opacity: 0, y: -8 }}
                transition={{ duration: 0.2 }}
                className="phone-list"
              >
                <div className="phone-ledger-head">
                  <span className="phone-list__hint">Client-side Argon2id DEK</span>
                  <motion.button
                    type="button"
                    whileTap={{ scale: 0.96 }}
                    onClick={() => setVaultUnlocked((v) => !v)}
                    className="phone-mini-btn"
                  >
                    {vaultUnlocked ? <Lock size={12} /> : <Fingerprint size={12} />}
                    {vaultUnlocked ? "Lock DEK" : "Unlock with Biometrics"}
                  </motion.button>
                </div>
                <div className="phone-vault-card">
                  <div className="phone-vault-card__row">
                    <span>Postgres Root Passphrase</span>
                    {vaultUnlocked ? <Unlock size={13} /> : <Lock size={13} />}
                  </div>
                  <div className="phone-vault-card__secret">
                    {vaultUnlocked
                      ? "spn_prod_94k2_tailscale_root"
                      : "aes256:9f8a2c10e7::b4d1...e90f"}
                  </div>
                </div>
                <div className="phone-vault-card">
                  <div className="phone-vault-card__row">
                    <span>Encrypted Journal · 22 Dec</span>
                    {vaultUnlocked ? <Unlock size={13} /> : <Lock size={13} />}
                  </div>
                  <div className="phone-vault-card__secret">
                    {vaultUnlocked
                      ? "Shipped v1.0.0 APK and verified Postgres delta sync."
                      : "aes256:31c4a09d12::88a1...4c21"}
                  </div>
                </div>
              </motion.div>
            )}

            {tab === "focus" && (
              <motion.div
                key="focus"
                initial={{ opacity: 0, y: 8 }}
                animate={{ opacity: 1, y: 0 }}
                exit={{ opacity: 0, y: -8 }}
                transition={{ duration: 0.2 }}
                className="phone-list"
              >
                <div className="phone-ledger-head">
                  <span className="phone-list__hint">Untouchable Safety Whitelist</span>
                  <motion.button
                    type="button"
                    whileTap={{ scale: 0.96 }}
                    onClick={() => setFocusRunning((v) => !v)}
                    className="phone-mini-btn"
                  >
                    {focusRunning ? "Pause Timer" : "Resume Timer"}
                  </motion.button>
                </div>
                <div className="phone-whitelist">
                  {["Dialer", "UPI / Banking", "Maps", "Camera", "Emergency SOS"].map((app) => (
                    <span key={app} className="phone-whitelist__chip">
                      <ShieldCheck size={12} />
                      {app}
                    </span>
                  ))}
                </div>
                <div className="phone-blocked-note">
                  Social feeds &amp; distraction routes remain gated until session completes.
                </div>
              </motion.div>
            )}
          </AnimatePresence>
        </div>

        {/* Floating Capsule Bottom Dock */}
        <div className="phone-dock-wrap">
          <div className="phone-dock" role="tablist" aria-label="Spine mobile simulator tabs">
            {(
              [
                { id: "today", label: "Today", Icon: Inbox },
                { id: "ledger", label: "Ledger", Icon: IndianRupee },
                { id: "vault", label: "Vault", Icon: Lock },
                { id: "focus", label: "Focus", Icon: Timer },
              ] as const
            ).map(({ id, label, Icon }) => {
              const active = tab === id;
              return (
                <button
                  key={id}
                  type="button"
                  role="tab"
                  aria-selected={active}
                  onClick={() => setTab(id)}
                  className={`phone-dock__btn ${active ? "is-active" : ""}`}
                >
                  {active && (
                    <motion.span
                      layoutId="dock-pill"
                      className="phone-dock__pill"
                      transition={{ type: "spring", stiffness: 450, damping: 32 }}
                    />
                  )}
                  <Icon size={14} className="phone-dock__icon" />
                  <span>{label}</span>
                </button>
              );
            })}
          </div>
        </div>
      </div>
    </motion.div>
  );
}
