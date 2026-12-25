"use client";

import { AnimatePresence, motion } from "framer-motion";
import { BookOpen, Cpu, Database, KeyRound, Server, Terminal } from "lucide-react";
import { useState } from "react";

type DocChapter = "topology" | "crypto" | "sync" | "api" | "selfhost";

const CHAPTERS: { id: DocChapter; label: string; Icon: typeof Cpu }[] = [
  { id: "topology", label: "Topology & Stack", Icon: Cpu },
  { id: "crypto", label: "Auth & Vault Crypto", Icon: KeyRound },
  { id: "sync", label: "Offline Sync Protocol", Icon: Database },
  { id: "api", label: "HTTP API Surface", Icon: Server },
  { id: "selfhost", label: "Self-Hosting & Backup", Icon: Terminal },
];

const STACK_ROWS = [
  { layer: "Package manager", impl: "pnpm workspaces + Turborepo" },
  { layer: "Runtime", impl: "Node.js 24 (pinned in Dockerfile, engines, CI)" },
  { layer: "API", impl: "Hono (@hono/node-server), Zod validation, jose JWTs" },
  { layer: "Server DB", impl: "SQLite via node:sqlite (default) or PostgreSQL 16 via pg" },
  { layer: "Mobile", impl: "Expo SDK 52, React Native 0.76, Expo Router 4, Zustand" },
  { layer: "Mobile storage", impl: "expo-sqlite with WAL + FTS5" },
  { layer: "Crypto", impl: "@noble/hashes Argon2id, WebCrypto AES-256-GCM, RFC 6238 TOTP" },
  { layer: "Lint / Test", impl: "Biome, Vitest, Playwright" },
];

const ENDPOINTS = [
  { method: "GET", path: "/health", desc: "Liveness & database adapter check" },
  { method: "GET", path: "/api/v1/auth/status", desc: "Single-user bootstrap & 2FA state" },
  { method: "POST", path: "/api/v1/auth/sign-up", desc: "Account creation (Argon2id + pepper)" },
  { method: "POST", path: "/api/v1/auth/sign-in", desc: "JWT access + rotating refresh token" },
  { method: "POST", path: "/api/v1/auth/2fa/*", desc: "TOTP setup, verify, and 8 backup codes" },
  { method: "GET/PUT", path: "/api/v1/auth/vault-keys", desc: "Opaque wrapped DEK bundle storage" },
  { method: "POST", path: "/api/v1/sync/push", desc: "Idempotent batch push + 3-way merge" },
  { method: "GET", path: "/api/v1/sync/pull", desc: "Cursor delta pull (?after_seq=N)" },
  { method: "POST", path: "/api/v1/finance/ingest", desc: "Bank/UPI alert & CSV/PDF ingestion" },
];

export function DocsView() {
  const [chapter, setChapter] = useState<DocChapter>("topology");

  return (
    <div className="container subpage-wrap">
      <motion.div
        className="page-hero"
        initial={{ opacity: 0, y: 16 }}
        animate={{ opacity: 1, y: 0 }}
        transition={{ duration: 0.45, ease: [0.22, 1, 0.36, 1] }}
      >
        <span className="mono-kicker">TECHNICAL REFERENCE · 02-ARCHITECTURE</span>
        <h1 className="page-title">System Documentation</h1>
        <p className="page-lead">
          Implemented architecture of Spine&apos;s modular monolith, zero-knowledge key hierarchy,
          delta sync engine, and self-hosting deployment.
        </p>
      </motion.div>

      <div className="docs-layout">
        <aside className="docs-sidebar" aria-label="Documentation chapters">
          <div className="docs-sidebar__head">
            <BookOpen size={14} />
            <span>Chapters</span>
          </div>
          <nav className="docs-nav">
            {CHAPTERS.map(({ id, label, Icon }) => {
              const active = chapter === id;
              return (
                <button
                  key={id}
                  type="button"
                  onClick={() => setChapter(id)}
                  className={`docs-nav__btn ${active ? "is-active" : ""}`}
                >
                  {active && (
                    <motion.span
                      layoutId="doc-tab"
                      className="docs-nav__bg"
                      transition={{ type: "spring", stiffness: 420, damping: 32 }}
                    />
                  )}
                  <Icon size={15} className="docs-nav__icon" />
                  <span className="docs-nav__label">{label}</span>
                </button>
              );
            })}
          </nav>
        </aside>

        <div className="docs-content">
          <AnimatePresence mode="wait">
            {chapter === "topology" && (
              <motion.article
                key="topology"
                initial={{ opacity: 0, y: 10 }}
                animate={{ opacity: 1, y: 0 }}
                exit={{ opacity: 0, y: -10 }}
                transition={{ duration: 0.2 }}
                className="docs-article"
              >
                <h2>Monorepo Topology &amp; Stack</h2>
                <p>
                  Spine is organized as a pnpm + Turborepo monorepo with a single-source entity
                  registry in <code>packages/types/src/entity-specs.ts</code>. Schema changes are
                  plain SQL migrations (<code>drizzle-orm</code> is not used).
                </p>

                <pre className="docs-code">
                  <code>{`apps/
  server/      Hono API on Node 24 (SQLite or PostgreSQL 16)
  mobile/      Expo SDK 52 + React Native 0.76 + Expo Router 4
  web/         React 18 + Vite (early shell)
  landing/     Marketing, docs & self-host landing site
  mac-daemon/  Standalone Remote Mac companion daemon (port 8787)
packages/
  types/       Zod schemas, entity specs, sync + auth contracts
  crypto/      Argon2id KDF, AES-256-GCM envelope encryption, TOTP
  core/        Local SQLite store, migrations, sync engine, domain services
  db/          Server adapters: node:sqlite and PostgreSQL
  api-client/  Typed client shared by mobile and web`}</code>
                </pre>

                <h3>Native Android &amp; iOS Modules</h3>
                <p>
                  <code>apps/mobile/modules/</code> houses 4 local Expo native modules (
                  <code>spine-live-surface</code>, <code>spine-system-hooks</code>,{" "}
                  <code>spine-widgets</code>, <code>spine-blocker</code>) providing Android
                  Autofill, Share Sheet, Quick Settings Tiles, App Widgets, Live Surface
                  notifications, and Accessibility/UsageStats/VPN/Device Admin OS enforcement.
                </p>

                <h3>Implemented Stack</h3>
                <div className="docs-table-wrap">
                  <table className="docs-table">
                    <thead>
                      <tr>
                        <th>Layer</th>
                        <th>Implementation</th>
                      </tr>
                    </thead>
                    <tbody>
                      {STACK_ROWS.map((row) => (
                        <tr key={row.layer}>
                          <td>
                            <strong>{row.layer}</strong>
                          </td>
                          <td>{row.impl}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </motion.article>
            )}

            {chapter === "crypto" && (
              <motion.article
                key="crypto"
                initial={{ opacity: 0, y: 10 }}
                animate={{ opacity: 1, y: 0 }}
                exit={{ opacity: 0, y: -10 }}
                transition={{ duration: 0.2 }}
                className="docs-article"
              >
                <h2>Authentication &amp; Zero-Knowledge Key Hierarchy</h2>
                <p>Spine enforces two strictly independent cryptographic layers:</p>
                <ul>
                  <li>
                    <strong>Account login:</strong> Email + password hashed with Argon2id +
                    server-side <code>SPINE_PASSWORD_PEPPER</code>, optional TOTP 2FA, and 8
                    single-use Argon2id-hashed backup codes. Sessions use JWT access tokens paired
                    with SHA-256 hashed rotating refresh tokens.
                  </li>
                  <li>
                    <strong>Zero-Knowledge Vault &amp; Journal:</strong> The Vault Master Password
                    derives a 256-bit Data Encryption Key (DEK) with Argon2id (64 MiB / t=3 / p=1).
                    The DEK is wrapped for both the master password and a 24-word recovery key. The
                    server only ever stores an opaque bundle.
                  </li>
                </ul>

                <h3>Hardware Biometric Gate</h3>
                <p>
                  On mobile, the wrapped DEK is kept in SecureStore behind{" "}
                  <code>requireAuthentication</code> (Face ID / Touch ID / Android BiometricPrompt).
                  The OS prompt is the gate; backgrounding the app locks the Vault immediately.
                </p>

                <h3>Production Startup Guardrails</h3>
                <p>
                  Production startup refuses to boot without <code>SPINE_PASSWORD_PEPPER</code>, a
                  non-dev JWT secret of at least 32 characters, and a non-dev master key.
                </p>
              </motion.article>
            )}

            {chapter === "sync" && (
              <motion.article
                key="sync"
                initial={{ opacity: 0, y: 10 }}
                animate={{ opacity: 1, y: 0 }}
                exit={{ opacity: 0, y: -10 }}
                transition={{ duration: 0.2 }}
                className="docs-article"
              >
                <h2>Offline-First Delta Sync Protocol</h2>
                <p>
                  Every domain write updates the local SQLite row (in <code>WAL</code> mode) and
                  appends a <code>local_sync_outbox</code> record in the same atomic transaction,
                  carrying the client mutation ID, op, payload, <code>base_version</code>, and{" "}
                  <code>base_payload_json</code> snapshot.
                </p>

                <h3>Push Reconciliation (POST /api/v1/sync/push)</h3>
                <ol>
                  <li>
                    Returns <code>DUPLICATE</code> immediately for a mutation ID already recorded in{" "}
                    <code>processed_mutations</code>.
                  </li>
                  <li>Validates payload structure through the single-source Zod entity spec.</li>
                  <li>
                    Applies a three-way field merge when <code>base_version</code> is stale and{" "}
                    <code>base_payload</code> exists (non-overlapping fields merge; true conflicts
                    keep the server value and report in <code>field_conflicts</code>).
                  </li>
                  <li>
                    Assigns <code>version + 1</code> and a monotonic per-user{" "}
                    <code>server_seq</code>.
                  </li>
                </ol>

                <h3>Cursor Safety &amp; Dead-Letter Queue</h3>
                <p>
                  If a pulled record belongs to an entity with an unpushed local mutation, the
                  client defers it and caps <code>last_pulled_seq</code> at{" "}
                  <code>first_deferred_seq - 1</code> so no change is silently lost. Unresolvable
                  rejections move to <code>dead_lettered_at_ms</code> after <code>maxRetries</code>.
                </p>
              </motion.article>
            )}

            {chapter === "api" && (
              <motion.article
                key="api"
                initial={{ opacity: 0, y: 10 }}
                animate={{ opacity: 1, y: 0 }}
                exit={{ opacity: 0, y: -10 }}
                transition={{ duration: 0.2 }}
                className="docs-article"
              >
                <h2>HTTP API Surface</h2>
                <p>
                  CORS is deny-by-default and only allows origins listed in{" "}
                  <code>SPINE_CORS_ORIGINS</code>. Request bodies are capped at 1 MiB, responses
                  carry Hono security headers, and unknown routes return structured JSON{" "}
                  <code>NOT_FOUND</code> errors.
                </p>

                <div className="docs-table-wrap">
                  <table className="docs-table">
                    <thead>
                      <tr>
                        <th>Method</th>
                        <th>Endpoint</th>
                        <th>Purpose</th>
                      </tr>
                    </thead>
                    <tbody>
                      {ENDPOINTS.map((ep) => (
                        <tr key={ep.path}>
                          <td>
                            <span className="method-badge">{ep.method}</span>
                          </td>
                          <td>
                            <code>{ep.path}</code>
                          </td>
                          <td>{ep.desc}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </motion.article>
            )}

            {chapter === "selfhost" && (
              <motion.article
                key="selfhost"
                initial={{ opacity: 0, y: 10 }}
                animate={{ opacity: 1, y: 0 }}
                exit={{ opacity: 0, y: -10 }}
                transition={{ duration: 0.2 }}
                className="docs-article"
              >
                <h2>Self-Hosting, Bootstrap CLI &amp; Backups</h2>
                <p>
                  Boot the hardened 2-container Docker stack (<code>spine-server</code> +{" "}
                  <code>postgres:16</code> + optional Caddy HTTPS) or run the one-command bootstrap
                  CLI to generate a terminal QR pairing payload (
                  <code>{`{ serverUrl, setupToken }`}</code>).
                </p>

                <pre className="docs-code">
                  <code>{`# 1. Start server & Postgres 16
cd docker && docker compose up --build -d

# 2. Run nightly DB backup & verification
make backup-db

# 3. Local development (SQLite default)
pnpm --filter @spine/server dev`}</code>
                </pre>

                <h3>Portable .spinebackup Archives</h3>
                <p>
                  Export an encrypted <code>.spinebackup</code> archive directly from Settings on
                  Android or restore onto a fresh Postgres 16 server without vendor lock-in.
                </p>
              </motion.article>
            )}
          </AnimatePresence>
        </div>
      </div>
    </div>
  );
}
