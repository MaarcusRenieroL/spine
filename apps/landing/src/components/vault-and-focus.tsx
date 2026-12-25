"use client";

import { AnimatePresence, motion } from "framer-motion";
import { Eye, EyeOff, Lock, ShieldAlert, ShieldCheck } from "lucide-react";
import { useState } from "react";

const WHITELIST_APPS = [
  { id: "dialer", name: "Dialer", note: "Calls always reachable" },
  { id: "upi", name: "UPI / Banking", note: "Payments never blocked" },
  { id: "maps", name: "Maps", note: "Navigation unlocked" },
  { id: "camera", name: "Camera", note: "Instant capture" },
  { id: "sos", name: "Emergency SOS", note: "Hardcoded bypass" },
];

const GATED_APPS = [
  { id: "ig", name: "Instagram" },
  { id: "x", name: "X / Twitter" },
  { id: "yt", name: "YouTube" },
  { id: "reddit", name: "Reddit" },
];

export function VaultAndFocus() {
  const [serverView, setServerView] = useState(true);
  const [gateStatus, setGateStatus] = useState<{
    id: string;
    name: string;
    allowed: boolean;
    note: string;
  } | null>(null);

  return (
    <section id="security" className="section">
      <div className="container">
        <motion.div
          className="section-head"
          initial={{ opacity: 0, y: 18 }}
          whileInView={{ opacity: 1, y: 0 }}
          viewport={{ once: true, margin: "-80px" }}
          transition={{ duration: 0.45, ease: [0.22, 1, 0.36, 1] }}
        >
          <span className="mono-kicker">02 · PRIVACY &amp; DISCIPLINE BOUNDARIES</span>
          <h2 className="section-title">
            Zero-knowledge encryption.{" "}
            <span className="muted-inline">Untouchable emergency access.</span>
          </h2>
          <p className="section-lead">
            Inspect what your self-hosted Postgres server actually sees, and test Spine&apos;s
            Blocking Action Gate against the hardcoded 5-app Safety Whitelist.
          </p>
        </motion.div>

        <div className="split-grid">
          {/* Card 1: Zero-knowledge boundary */}
          <motion.div
            className="feature-panel"
            initial={{ opacity: 0, y: 18 }}
            whileInView={{ opacity: 1, y: 0 }}
            viewport={{ once: true, margin: "-60px" }}
            transition={{ duration: 0.45 }}
          >
            <div className="feature-panel__head">
              <div>
                <h3>Zero-Knowledge Boundary</h3>
                <p>Argon2id + AES-256-GCM encrypted on-device before sync.</p>
              </div>
              <button
                type="button"
                onClick={() => setServerView((v) => !v)}
                className="pill-toggle"
              >
                {serverView ? <EyeOff size={14} /> : <Eye size={14} />}
                <span>
                  {serverView ? "Server View (Ciphertext)" : "Device View (DEK Unlocked)"}
                </span>
              </button>
            </div>

            <div className="zk-box">
              <div className="zk-box__row">
                <span className="zk-box__label">
                  <Lock size={13} />
                  vault_items · Postgres Root
                </span>
                <AnimatePresence mode="wait">
                  <motion.code
                    key={serverView ? "s1" : "d1"}
                    initial={{ opacity: 0, y: 4 }}
                    animate={{ opacity: 1, y: 0 }}
                    exit={{ opacity: 0, y: -4 }}
                    transition={{ duration: 0.18 }}
                    className={`zk-box__value ${serverView ? "is-cipher" : ""}`}
                  >
                    {serverView
                      ? "v1:gcm:iv=9a3f81c2:tag=e812b0:ct=44f91a0e8c72d1..."
                      : "spn_prod_94k2_tailscale_root (TOTP: 492 810)"}
                  </motion.code>
                </AnimatePresence>
              </div>

              <div className="zk-box__row">
                <span className="zk-box__label">
                  <Lock size={13} />
                  journal_entries · Evening Note
                </span>
                <AnimatePresence mode="wait">
                  <motion.code
                    key={serverView ? "s2" : "d2"}
                    initial={{ opacity: 0, y: 4 }}
                    animate={{ opacity: 1, y: 0 }}
                    exit={{ opacity: 0, y: -4 }}
                    transition={{ duration: 0.18 }}
                    className={`zk-box__value ${serverView ? "is-cipher" : ""}`}
                  >
                    {serverView
                      ? "v1:gcm:iv=7c11d904:tag=21ab99:ct=8810bc34fe1902..."
                      : "Shipped v1.0.0 APK, verified Postgres delta outbox."}
                  </motion.code>
                </AnimatePresence>
              </div>

              <div className="zk-box__foot">
                <span>Omitted from plaintext FTS5 index &amp; future AI context</span>
                <code>packages/crypto</code>
              </div>
            </div>
          </motion.div>

          {/* Card 2: Blocking Action Gate & Safety Whitelist */}
          <motion.div
            className="feature-panel"
            initial={{ opacity: 0, y: 18 }}
            whileInView={{ opacity: 1, y: 0 }}
            viewport={{ once: true, margin: "-60px" }}
            transition={{ duration: 0.45, delay: 0.08 }}
          >
            <div className="feature-panel__head">
              <div>
                <h3>Blocking Action Gate</h3>
                <p>Click any app below to test enforcement during a Focus session.</p>
              </div>
              <span className="mono-badge">5 WHITELISTED</span>
            </div>

            <div className="gate-groups">
              <div>
                <span className="gate-label">Always Whitelisted (Untouchable)</span>
                <div className="gate-chips">
                  {WHITELIST_APPS.map((app) => (
                    <motion.button
                      key={app.id}
                      type="button"
                      whileTap={{ scale: 0.96 }}
                      onClick={() =>
                        setGateStatus({
                          id: app.id,
                          name: app.name,
                          allowed: true,
                          note: app.note,
                        })
                      }
                      className="gate-chip is-safe"
                    >
                      <ShieldCheck size={13} />
                      {app.name}
                    </motion.button>
                  ))}
                </div>
              </div>

              <div>
                <span className="gate-label">Gated During Focus</span>
                <div className="gate-chips">
                  {GATED_APPS.map((app) => (
                    <motion.button
                      key={app.id}
                      type="button"
                      whileTap={{ x: [-3, 3, -2, 2, 0], transition: { duration: 0.25 } }}
                      onClick={() =>
                        setGateStatus({
                          id: app.id,
                          name: app.name,
                          allowed: false,
                          note: "Blocked until Pomodoro completes",
                        })
                      }
                      className="gate-chip is-gated"
                    >
                      <ShieldAlert size={13} />
                      {app.name}
                    </motion.button>
                  ))}
                </div>
              </div>
            </div>

            <AnimatePresence mode="wait">
              {gateStatus && (
                <motion.div
                  key={gateStatus.id}
                  initial={{ opacity: 0, y: 6 }}
                  animate={{ opacity: 1, y: 0 }}
                  exit={{ opacity: 0, y: -6 }}
                  className={`gate-feedback ${gateStatus.allowed ? "is-safe" : "is-gated"}`}
                >
                  <strong>{gateStatus.name}:</strong> {gateStatus.note}
                </motion.div>
              )}
            </AnimatePresence>
          </motion.div>
        </div>
      </div>
    </section>
  );
}
