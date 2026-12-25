"use client";

import { AnimatePresence, motion } from "framer-motion";
import { ArrowUpRight, Check, Copy, Download, Terminal } from "lucide-react";
import { useState } from "react";

type InstallTab = "docker" | "cli" | "apk";

const COMMANDS: Record<
  InstallTab,
  { cmd: string; lines: { label: string; value: string; status: string }[] }
> = {
  docker: {
    cmd: "cd docker && docker compose up --build -d",
    lines: [
      { label: "spine-postgres", value: "postgres:16-alpine", status: "healthy · 5432" },
      { label: "spine-server", value: "hono-node24", status: "healthy · 3000" },
      { label: "spine-web", value: "vite-spa", status: "healthy · 8080" },
    ],
  },
  cli: {
    cmd: "brew install spine-os/tap/spine && spine bootstrap --qr",
    lines: [
      { label: "serverUrl", value: "https://spine.tailnet.ts.net", status: "verified" },
      { label: "setupToken", value: "spn_qr_pair_60s", status: "ready to scan" },
      { label: "database", value: "sqlite-wal + pg16", status: "migrated" },
    ],
  },
  apk: {
    cmd: "curl -LO https://github.com/MaarcusRenieroL/spine/releases/download/v1.0.0/spine-v1.0.0-build18.apk",
    lines: [
      { label: "version", value: "v1.0.0 (build 18)", status: "78 MB APK" },
      { label: "crypto", value: "Argon2id + AES-256-GCM", status: "on-device" },
      { label: "sync", value: "Tailscale / LAN", status: "60s QR pair" },
    ],
  },
};

export function InstallTerminal() {
  const [tab, setTab] = useState<InstallTab>("docker");
  const [copied, setCopied] = useState(false);

  const current = COMMANDS[tab];

  const handleCopy = () => {
    void navigator.clipboard?.writeText(current.cmd);
    setCopied(true);
    window.setTimeout(() => setCopied(false), 1800);
  };

  return (
    <section id="install" className="section">
      <div className="container">
        <div className="install-split">
          <motion.div
            className="install-copy"
            initial={{ opacity: 0, y: 18 }}
            whileInView={{ opacity: 1, y: 0 }}
            viewport={{ once: true, margin: "-80px" }}
            transition={{ duration: 0.45 }}
          >
            <span className="mono-kicker">04 · SELF-HOST &amp; ANDROID RELEASE</span>
            <h2 className="section-title">
              Boot in one command.{" "}
              <span className="muted-inline">Pair over Tailscale in 60 seconds.</span>
            </h2>
            <p className="section-lead">
              Run your own Postgres 16 + Hono sync backend with Docker Compose, then install the 78
              MB standalone Android APK and scan the terminal QR code.
            </p>

            <div className="spec-rows">
              <div className="spec-row">
                <span>Android APK</span>
                <strong className="tabular-nums">v1.0.0 (build 18) · 78 MB</strong>
              </div>
              <div className="spec-row">
                <span>Sync Server</span>
                <strong>Hono on Node 24 + Postgres 16</strong>
              </div>
              <div className="spec-row">
                <span>Portable Backup</span>
                <strong>Encrypted .spinebackup archive</strong>
              </div>
            </div>

            <div className="hero-actions">
              <motion.a
                whileHover={{ y: -2 }}
                whileTap={{ scale: 0.98 }}
                href="https://github.com/MaarcusRenieroL/spine/releases/latest"
                className="btn btn-primary"
              >
                <Download size={16} />
                Download Android APK
              </motion.a>
              <motion.a
                whileHover={{ y: -2 }}
                whileTap={{ scale: 0.98 }}
                href="https://github.com/MaarcusRenieroL/spine"
                className="btn btn-secondary"
              >
                View GitHub Repo
                <ArrowUpRight size={16} />
              </motion.a>
            </div>
          </motion.div>

          <motion.div
            className="terminal-card"
            initial={{ opacity: 0, y: 18 }}
            whileInView={{ opacity: 1, y: 0 }}
            viewport={{ once: true, margin: "-80px" }}
            transition={{ duration: 0.45, delay: 0.08 }}
          >
            <div className="terminal-card__bar">
              <div className="terminal-dots" aria-hidden="true">
                <span />
                <span />
                <span />
              </div>
              <div className="terminal-tabs" role="tablist" aria-label="Install method">
                {(
                  [
                    { id: "docker", label: "Docker Compose" },
                    { id: "cli", label: "Bootstrap CLI" },
                    { id: "apk", label: "Android APK" },
                  ] as const
                ).map((item) => {
                  const active = tab === item.id;
                  return (
                    <button
                      key={item.id}
                      type="button"
                      role="tab"
                      aria-selected={active}
                      onClick={() => setTab(item.id)}
                      className={`terminal-tab ${active ? "is-active" : ""}`}
                    >
                      {active && (
                        <motion.span
                          layoutId="term-tab-pill"
                          className="terminal-tab__bg"
                          transition={{ type: "spring", stiffness: 450, damping: 32 }}
                        />
                      )}
                      <span>{item.label}</span>
                    </button>
                  );
                })}
              </div>
            </div>

            <div className="terminal-cmd-box">
              <Terminal size={15} className="terminal-cmd-box__icon" />
              <code>{current.cmd}</code>
              <button
                type="button"
                onClick={handleCopy}
                className="copy-btn"
                aria-label="Copy command"
              >
                <AnimatePresence mode="wait">
                  {copied ? (
                    <motion.span
                      key="check"
                      initial={{ scale: 0.6, opacity: 0 }}
                      animate={{ scale: 1, opacity: 1 }}
                      exit={{ scale: 0.6, opacity: 0 }}
                    >
                      <Check size={14} />
                    </motion.span>
                  ) : (
                    <motion.span
                      key="copy"
                      initial={{ scale: 0.6, opacity: 0 }}
                      animate={{ scale: 1, opacity: 1 }}
                      exit={{ scale: 0.6, opacity: 0 }}
                    >
                      <Copy size={14} />
                    </motion.span>
                  )}
                </AnimatePresence>
              </button>
            </div>

            <div className="terminal-output">
              <AnimatePresence mode="wait">
                <motion.div
                  key={tab}
                  initial={{ opacity: 0, y: 6 }}
                  animate={{ opacity: 1, y: 0 }}
                  exit={{ opacity: 0, y: -6 }}
                  transition={{ duration: 0.2 }}
                  className="terminal-output__rows"
                >
                  {current.lines.map((line) => (
                    <div key={line.label} className="terminal-output__row">
                      <span className="terminal-output__ok">✓</span>
                      <span className="terminal-output__name">{line.label}</span>
                      <span className="terminal-output__val">{line.value}</span>
                      <span className="terminal-output__status">{line.status}</span>
                    </div>
                  ))}
                </motion.div>
              </AnimatePresence>
            </div>
          </motion.div>
        </div>
      </div>
    </section>
  );
}
