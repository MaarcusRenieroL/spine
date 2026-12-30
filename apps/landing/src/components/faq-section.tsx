"use client";

import { AnimatePresence, motion } from "framer-motion";
import { ChevronDown, Download } from "lucide-react";
import { useState } from "react";

const FAQS = [
  {
    q: "Does Spine work 100% offline without a server or LLM key?",
    a: "Yes. Every module reads and writes local SQLite in WAL mode first and queues mutations in local_sync_outbox. Core workflows are deterministic and require zero cloud or LLM API keys.",
  },
  {
    q: "Can my self-hosted Postgres server read Vault items or encrypted journals?",
    a: "No. Vault secrets and encrypted journal entries are encrypted on-device with Argon2id + AES-256-GCM before hitting the sync outbox. Server workers and sync endpoints only see opaque ciphertext.",
  },
  {
    q: "Which apps remain accessible during Blocking Action Gates?",
    a: "Dialer, UPI & Banking, Maps, Camera, and Emergency SOS are hardcoded on the Safety Whitelist and are always preserved.",
  },
  {
    q: "Why does Spine store INR amounts as integer paise?",
    a: "Storing 48,000 paise instead of 480.00 avoids floating-point rounding drift across double-entry accounts, budgets, and credit card cycles.",
  },
  {
    q: "How do I back up or migrate my entire Spine database?",
    a: "Export a single encrypted .spinebackup archive from Settings and restore it onto any fresh Android APK install or self-hosted Postgres 16 instance.",
  },
];

export function FaqSection() {
  const [openIdx, setOpenIdx] = useState<number | null>(0);

  return (
    <section id="faq" className="section">
      <div className="container">
        <div className="faq-split">
          <motion.div transition={{ duration: 0.45 }}>
            <span className="mono-kicker">06 · ARCHITECTURE FAQ</span>
            <h2 className="section-title">
              Common questions. <span className="muted-inline">Honest guarantees.</span>
            </h2>
          </motion.div>

          <div className="faq-right">
            <div className="faq-list">
              {FAQS.map((item, idx) => {
                const isOpen = openIdx === idx;
                return (
                  <div key={item.q} className={`faq-item ${isOpen ? "is-open" : ""}`}>
                    <button
                      type="button"
                      aria-expanded={isOpen}
                      onClick={() => setOpenIdx(isOpen ? null : idx)}
                      className="faq-trigger"
                    >
                      <span>{item.q}</span>
                      <motion.span
                        animate={{ rotate: isOpen ? 180 : 0 }}
                        transition={{ duration: 0.2 }}
                        className="faq-chev"
                      >
                        <ChevronDown size={18} />
                      </motion.span>
                    </button>
                    <AnimatePresence initial={false}>
                      {isOpen && (
                        <motion.div
                          initial={{ height: 0, opacity: 0 }}
                          animate={{ height: "auto", opacity: 1 }}
                          exit={{ height: 0, opacity: 0 }}
                          transition={{ duration: 0.24, ease: [0.22, 1, 0.36, 1] }}
                          style={{ overflow: "hidden" }}
                        >
                          <p className="faq-answer">{item.a}</p>
                        </motion.div>
                      )}
                    </AnimatePresence>
                  </div>
                );
              })}
            </div>
            <div className="faq-cta">
              <a
                className="btn btn-primary"
                href="https://github.com/MaarcusRenieroL/spine/releases/latest"
              >
                <Download size={24} aria-hidden="true" />
                Download Android APK
              </a>
            </div>
          </div>
        </div>
      </div>
    </section>
  );
}
