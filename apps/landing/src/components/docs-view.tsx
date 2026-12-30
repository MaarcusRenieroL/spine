"use client";

import {
  AlertTriangle,
  BookOpen,
  Check,
  Copy,
  Info,
  KeyRound,
  Search,
  ShieldCheck,
} from "lucide-react";
import { type ReactNode, useEffect, useMemo, useRef, useState } from "react";
import {
  API_ENDPOINTS_CATALOG,
  DOC_CHAPTERS,
  DOC_TIERS,
  type DocChapterId,
  ENTITY_SPECS_CATALOG,
  ENV_VARS_CATALOG,
  GLOSSARY_CATALOG,
} from "../lib/docs-data";

const STACK_ROWS = [
  { layer: "Package manager", impl: "pnpm workspaces + Turborepo" },
  { layer: "Runtime", impl: "Node.js 24 (pinned in Dockerfile, engines, .node-version)" },
  { layer: "API", impl: "Hono (@hono/node-server), Zod validation, jose JWTs" },
  { layer: "Server DB", impl: "SQLite via node:sqlite (default) or PostgreSQL 16 via pg" },
  { layer: "Mobile", impl: "Expo SDK 52, React Native 0.76, Expo Router 4, Zustand" },
  { layer: "Mobile storage", impl: "expo-sqlite with WAL + FTS5 (no Drizzle ORM)" },
  { layer: "Crypto", impl: "@noble/hashes Argon2id, WebCrypto AES-256-GCM, RFC 6238 TOTP" },
  {
    layer: "Android Native",
    impl: "Kotlin AccessibilityService, WindowManager Overlay, AlarmManager, VPN, Device Admin",
  },
];

const CRYPTO_LAYERS = [
  {
    id: "account",
    step: "LAYER 01",
    title: "Account Auth",
    short: "Argon2id + server pepper, TOTP, 8 backup codes.",
    detail:
      "Login passwords are verified server-side with Argon2id mixed with SPINE_PASSWORD_PEPPER. Sessions issue short-lived jose JWT access tokens plus SHA-256 hashed rotating refresh tokens stored in the sessions table.",
  },
  {
    id: "master",
    step: "LAYER 02",
    title: "Master Password",
    short: "Client-only Argon2id (64 MiB, t=3, p=1).",
    detail:
      "Derived strictly on-device from your Master Password (or 24-word Vault Recovery Key). Never transmitted to the server. Unwraps the symmetric 256-bit DEK stored in /api/v1/auth/vault-keys.",
  },
  {
    id: "dek",
    step: "LAYER 03",
    title: "AES-256-GCM DEK",
    short: "Encrypts Vault items & private Journal entries.",
    detail:
      "Every Vault item and encrypted Daily Journal entry is sealed client-side with AES-256-GCM using a unique IV and auth tag. Plaintext is excluded from local_search_fts and server workers.",
  },
] as const;

function InlineCode({ children }: { children: ReactNode }) {
  return <code className="docs-inline">{children}</code>;
}

function CodeBlock({ title, code }: { title: string; code: string }) {
  const [copied, setCopied] = useState(false);

  async function copy() {
    try {
      await navigator.clipboard.writeText(code);
      setCopied(true);
      window.setTimeout(() => setCopied(false), 1600);
    } catch {
      // Clipboard API unavailable (for example on an insecure origin): keep the label as Copy.
    }
  }

  return (
    <div className="docs-codeblock">
      <div className="docs-codeblock__bar">
        <span className="docs-codeblock__title">{title}</span>
        <button
          type="button"
          className="docs-codeblock__copy"
          aria-label={copied ? `Copied: ${title}` : `Copy code: ${title}`}
          onClick={() => void copy()}
        >
          {copied ? <Check size={12} aria-hidden="true" /> : <Copy size={12} aria-hidden="true" />}
          <span>{copied ? "Copied" : "Copy"}</span>
        </button>
      </div>
      <pre>
        <code>{code}</code>
      </pre>
    </div>
  );
}

type CalloutVariant = "info" | "security" | "destructive" | "tip";

function Callout({
  variant,
  title,
  children,
}: {
  variant: CalloutVariant;
  title: string;
  children: ReactNode;
}) {
  const Icon =
    variant === "security"
      ? KeyRound
      : variant === "destructive"
        ? AlertTriangle
        : variant === "tip"
          ? ShieldCheck
          : Info;
  return (
    <div className={`docs-callout docs-callout--${variant}`}>
      <Icon size={16} className="docs-callout__icon" aria-hidden="true" />
      <strong className="docs-callout__title">{title}</strong>
      <div className="docs-callout__body">{children}</div>
    </div>
  );
}

function Aside({ title, children }: { title: string; children: ReactNode }) {
  return (
    <details className="docs-aside" open>
      <summary>{title}</summary>
      <div className="docs-aside__body">{children}</div>
    </details>
  );
}

export function DocsView() {
  const [chapterId, setChapterId] = useState<DocChapterId>(DOC_CHAPTERS[0].id);
  const [query, setQuery] = useState("");
  const [entityQuery, setEntityQuery] = useState("");
  const [selectedEndpoint, setSelectedEndpoint] = useState("/api/v1/sync/push");
  const [selectedCryptoLayer, setSelectedCryptoLayer] = useState("dek");
  const [mergeScenario, setMergeScenario] = useState<"disjoint" | "conflict">("disjoint");

  const articleRef = useRef<HTMLDivElement>(null);
  const mountedRef = useRef(false);

  const filteredChapters = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q) return DOC_CHAPTERS;
    return DOC_CHAPTERS.filter(
      (c) =>
        c.label.toLowerCase().includes(q) ||
        c.summary.toLowerCase().includes(q) ||
        c.keywords.toLowerCase().includes(q) ||
        c.tier.toLowerCase().includes(q),
    );
  }, [query]);

  const filteredEntities = useMemo(() => {
    const q = entityQuery.trim().toLowerCase();
    if (!q) return ENTITY_SPECS_CATALOG;
    return ENTITY_SPECS_CATALOG.filter(
      (e) =>
        e.table.toLowerCase().includes(q) ||
        e.module.toLowerCase().includes(q) ||
        e.columns.toLowerCase().includes(q),
    );
  }, [entityQuery]);

  const activeIndex = DOC_CHAPTERS.findIndex((c) => c.id === chapterId);
  const current = DOC_CHAPTERS[activeIndex] ?? DOC_CHAPTERS[0];
  const prevChapter = activeIndex > 0 ? DOC_CHAPTERS[activeIndex - 1] : null;
  const nextChapter = activeIndex < DOC_CHAPTERS.length - 1 ? DOC_CHAPTERS[activeIndex + 1] : null;

  const activeCrypto = CRYPTO_LAYERS.find((l) => l.id === selectedCryptoLayer) ?? CRYPTO_LAYERS[2];
  const activeEndpoint =
    API_ENDPOINTS_CATALOG.find((e) => e.path === selectedEndpoint) ?? API_ENDPOINTS_CATALOG[0];

  useEffect(() => {
    if (!mountedRef.current) {
      mountedRef.current = true;
      return;
    }
    if (chapterId) {
      articleRef.current?.scrollIntoView({ block: "start" });
    }
  }, [chapterId]);

  return (
    <div className="container subpage-wrap">
      <header className="page-hero docs-hero">
        <div className="docs-hero__copy">
          <span className="mono-kicker">INTENSIVE TECHNICAL REFERENCE · SPINE V1.0.2</span>
          <h1 className="page-title">System Architecture &amp; Reference</h1>
          <p className="page-lead">
            12 chapters covering quick starts, zero-knowledge cryptography, SQLite WAL delta sync,
            Android WindowManager enforcement, all 42 EntitySpecs, and HTTP API v1.
          </p>
        </div>

        <label className="docs-field" htmlFor="docs-chapter-filter">
          <span className="docs-field__label">Filter chapters</span>
          <span className="docs-search">
            <Search size={15} className="docs-search__icon" aria-hidden="true" />
            <input
              id="docs-chapter-filter"
              type="search"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="Crypto, sync, Android..."
            />
            <span className="docs-search__count" aria-hidden="true">
              {filteredChapters.length}/{DOC_CHAPTERS.length}
            </span>
          </span>
        </label>
      </header>

      <div className="docs-layout docs-layout--toc">
        <aside className="docs-sidebar" aria-label="Documentation chapters">
          <div className="docs-sidebar__head">
            <BookOpen size={14} aria-hidden="true" />
            <span>Chapters</span>
          </div>

          {DOC_TIERS.map((tier) => {
            const items = filteredChapters.filter((c) => c.tier === tier);
            if (items.length === 0) return null;
            return (
              <div className="docs-group" key={tier}>
                <span className="docs-group__label">{tier}</span>
                <nav className="docs-nav" aria-label={tier}>
                  {items.map((item) => {
                    const active = item.id === chapterId;
                    return (
                      <button
                        key={item.id}
                        type="button"
                        className={`docs-nav__btn ${active ? "is-active" : ""}`}
                        aria-current={active ? "page" : undefined}
                        onClick={() => setChapterId(item.id)}
                      >
                        <span className="docs-nav__label">{item.label}</span>
                      </button>
                    );
                  })}
                </nav>
              </div>
            );
          })}

          {filteredChapters.length === 0 && (
            <p className="docs-empty">No chapters match &ldquo;{query.trim()}&rdquo;.</p>
          )}
        </aside>

        <div className="docs-content" ref={articleRef}>
          <article className="docs-article" aria-labelledby="docs-chapter-title">
            <header className="docs-article__head">
              <div className="docs-article__meta">
                <span className="mono-kicker">{current.eyebrow}</span>
                <span className="docs-pill">{current.readTime} read</span>
              </div>
              <h2 id="docs-chapter-title">{current.label}</h2>
              <p className="docs-article__summary">{current.summary}</p>
            </header>

            {current.id === "quickstart" && (
              <div className="docs-section">
                <h3 id="qs-modes">Choose Your Deployment Mode</h3>
                <div className="docs-modes">
                  <div className="docs-mode">
                    <span className="docs-mode__step">MODE 01</span>
                    <strong className="docs-mode__title">Local-Only Android</strong>
                    <span>Zero server required. All 17 modules run in local SQLite WAL.</span>
                  </div>
                  <div className="docs-mode">
                    <span className="docs-mode__step">MODE 02</span>
                    <strong className="docs-mode__title">Docker + Postgres 16</strong>
                    <span>Self-hosted Hono API + shared Postgres over Tailscale.</span>
                  </div>
                  <div className="docs-mode">
                    <span className="docs-mode__step">MODE 03</span>
                    <strong className="docs-mode__title">Contributor Dev</strong>
                    <span>Node 24 + pnpm workspaces + Metro hot reload.</span>
                  </div>
                </div>

                <h3 id="qs-local">Mode 1: Local-Only Android (60s)</h3>
                <p>
                  Install <InlineCode>spine-v1.0.2-build20.apk</InlineCode> (83 MB) from GitHub
                  Releases and tap <strong>Local-Only Mode</strong>. Every record commits to{" "}
                  <InlineCode>expo-sqlite</InlineCode> in WAL mode and queues into{" "}
                  <InlineCode>local_sync_outbox</InlineCode>.
                </p>

                <h3 id="qs-docker">Mode 2: Self-Hosted Docker + Postgres 16</h3>
                <p>
                  <InlineCode>docker/docker-compose.yml</InlineCode> runs{" "}
                  <InlineCode>spine-server</InlineCode> (Node 24 + Hono) and{" "}
                  <InlineCode>spine-web</InlineCode>, joining{" "}
                  <InlineCode>shared-dev-net</InlineCode> to connect to{" "}
                  <InlineCode>root-postgres</InlineCode>.
                </p>
                <CodeBlock
                  title="shell · production docker boot + qr pair"
                  code={`cp .env.example .env
docker compose -f docker/docker-compose.yml --env-file .env up -d
curl http://127.0.0.1:3000/health
./scripts/spine-bootstrap.sh`}
                />
                <Callout variant="security" title="Fail-Closed Production Secrets">
                  If <InlineCode>NODE_ENV=production</InlineCode>,{" "}
                  <InlineCode>loadServerConfig()</InlineCode> refuses to boot when{" "}
                  <InlineCode>SPINE_JWT_SECRET</InlineCode> (&lt;32 chars),{" "}
                  <InlineCode>SPINE_SERVER_MASTER_KEY</InlineCode>, or{" "}
                  <InlineCode>SPINE_PASSWORD_PEPPER</InlineCode> are missing or start with{" "}
                  <InlineCode>dev_</InlineCode>.
                </Callout>

                <h3 id="qs-dev">Mode 3: Local Contributor Dev Loop</h3>
                <CodeBlock
                  title="shell · node 24 monorepo dev"
                  code={`pnpm install
pnpm --filter @spine/server dev
pnpm --filter @spine/mobile android`}
                />
              </div>
            )}

            {current.id === "topology" && (
              <div className="docs-section">
                <h3 id="topo-map">Workspace &amp; Package Boundaries</h3>
                <CodeBlock
                  title="monorepo · workspace layout"
                  code={`apps/
  server/      Hono HTTP API on Node 24 (node:sqlite or PostgreSQL 16)
  mobile/      Expo SDK 52 + React Native 0.76 + Expo Router 4 + Zustand
  web/         React 18 + Vite web shell
  landing/     Static Next.js 15 landing & docs (plain CSS, no Tailwind)
  mac-daemon/  Standalone Remote Mac companion daemon (Node 24, port 8787)
packages/
  types/       Zod schemas, EntitySpecs, sync & auth contracts, SPINE_VERSION
  crypto/      @noble/hashes Argon2id, AES-256-GCM envelope encryption, TOTP
  core/        Local SQLite store, migrations, outbox sync engine, domain services
  db/          Server adapters: node:sqlite and pg (PostgreSQL 16)
  api-client/  Typed fetch client shared by mobile and web`}
                />

                <h3 id="topo-registry">Single-Source EntitySpec Pipeline</h3>
                <p>
                  <InlineCode>packages/types/src/entity-specs.ts</InlineCode> is the single source
                  of truth. <InlineCode>drizzle-orm</InlineCode> is not used; adding one{" "}
                  <InlineCode>EntitySpec</InlineCode> generates SQLite &amp; PG DDL, sync
                  validators, and FTS5 projections.
                </p>

                <h3 id="topo-stack">Pinned Stack Matrix</h3>
                <div className="docs-table-wrap">
                  <table className="docs-table docs-table--stack">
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
              </div>
            )}

            {current.id === "crypto" && (
              <div className="docs-section">
                <h3 id="cry-hierarchy">Interactive Key Hierarchy</h3>
                <div className="docs-layers">
                  {CRYPTO_LAYERS.map((layer) => {
                    const active = layer.id === selectedCryptoLayer;
                    return (
                      <button
                        key={layer.id}
                        type="button"
                        className={`docs-layer ${active ? "is-active" : ""}`}
                        aria-pressed={active}
                        onClick={() => setSelectedCryptoLayer(layer.id)}
                      >
                        <span className="docs-layer__step">{layer.step}</span>
                        <strong className="docs-layer__title">{layer.title}</strong>
                        <span>{layer.short}</span>
                      </button>
                    );
                  })}
                </div>
                <Callout variant="security" title={`${activeCrypto.step} · ${activeCrypto.title}`}>
                  {activeCrypto.detail}
                </Callout>

                <h3 id="cry-account">Account Auth, TOTP &amp; Session Rotation</h3>
                <p>
                  Account login uses Argon2id + <InlineCode>SPINE_PASSWORD_PEPPER</InlineCode>, RFC
                  6238 TOTP 2FA, and 8 single-use Argon2id-hashed backup codes. Refresh tokens are
                  stored as SHA-256 hashes to detect replay attacks.
                </p>

                <h3 id="cry-vault">Client DEK, Recovery Key &amp; Biometrics</h3>
                <p>
                  On mobile, the wrapped DEK is stored in <InlineCode>expo-secure-store</InlineCode>{" "}
                  behind <InlineCode>requireAuthentication</InlineCode> (Android BiometricPrompt /
                  Face ID). Backgrounding locks the Vault immediately.
                </p>

                <h3 id="cry-firewall">FTS5 &amp; Zero-Knowledge Firewall</h3>
                <Aside title="Deep Dive: Why Vault & Encrypted Journals never touch FTS5 or AI">
                  <InlineCode>journal_entries</InlineCode> with{" "}
                  <InlineCode>is_encrypted=true</InlineCode> and all{" "}
                  <InlineCode>vault_items</InlineCode> omit plaintext from{" "}
                  <InlineCode>local_search_fts</InlineCode>. Server sync workers and{" "}
                  <InlineCode>zero-knowledge-firewall.ts</InlineCode> only ever receive opaque
                  AES-256-GCM envelopes.
                </Aside>
              </div>
            )}

            {current.id === "sync" && (
              <div className="docs-section">
                <h3 id="syn-write">Atomic Local Write Transaction</h3>
                <p>
                  Every domain mutation writes the entity row (UUIDv7) and inserts a{" "}
                  <InlineCode>local_sync_outbox</InlineCode> record in the same SQLite WAL
                  transaction, capturing <InlineCode>mutation_id</InlineCode>,{" "}
                  <InlineCode>base_version</InlineCode>, and{" "}
                  <InlineCode>base_payload_json</InlineCode>.
                </p>

                <h3 id="syn-push">Push State Machine &amp; 3-Way Merge</h3>
                <fieldset
                  className="docs-tabs"
                  aria-label="Three-way merge scenario"
                  style={{ border: 0, padding: 0, margin: 0 }}
                >
                  <button
                    type="button"
                    className={`docs-tabs__btn ${mergeScenario === "disjoint" ? "is-active" : ""}`}
                    aria-pressed={mergeScenario === "disjoint"}
                    onClick={() => setMergeScenario("disjoint")}
                  >
                    Non-Overlapping Fields
                  </button>
                  <button
                    type="button"
                    className={`docs-tabs__btn ${mergeScenario === "conflict" ? "is-active" : ""}`}
                    aria-pressed={mergeScenario === "conflict"}
                    onClick={() => setMergeScenario("conflict")}
                  >
                    Same-Field Collision
                  </button>
                </fieldset>
                <CodeBlock
                  title={
                    mergeScenario === "disjoint"
                      ? "3-way merge · clean auto-merge"
                      : "3-way merge · server-wins + conflict log"
                  }
                  code={
                    mergeScenario === "disjoint"
                      ? `// Base (v2):   { title: "Buy milk", priority: "P2" }
// Local edit:  { title: "Buy oat milk", priority: "P2" }
// Server (v3): { title: "Buy milk", priority: "P1" }

// Result -> APPLIED (v4, server_seq: 512)
{ title: "Buy oat milk", priority: "P1" }`
                      : `// Base (v2):   { title: "Buy milk", due_date: "2026-12-26" }
// Local edit:  { title: "Buy almond milk", due_date: "2026-12-26" }
// Server (v3): { title: "Buy oat milk", due_date: "2026-12-26" }

// Result -> CONFLICT logged in sync_conflicts (field_name: "title")
{ title: "Buy oat milk" }`
                  }
                />

                <h3 id="syn-pull">Delta Pull, Deferred Records &amp; Cursor Safety</h3>
                <p>
                  <InlineCode>GET /api/v1/sync/pull?after_seq=N</InlineCode> returns rows ordered by{" "}
                  <InlineCode>server_seq</InlineCode>. Pending local entities defer the pull and cap{" "}
                  <InlineCode>last_pulled_seq</InlineCode> at{" "}
                  <InlineCode>first_deferred_seq - 1</InlineCode>.
                </p>

                <h3 id="syn-dlq">Retry Backoff &amp; Dead-Letter Queue</h3>
                <p>
                  Once <InlineCode>retry_count &gt;= maxRetries</InlineCode>,{" "}
                  <InlineCode>dead_lettered_at_ms</InlineCode> is stamped so poison mutations never
                  stall the outbox.
                </p>
              </div>
            )}

            {current.id === "alerts" && (
              <div className="docs-section">
                <h3 id="alt-tca">Deterministic TCA &amp; Evaluators</h3>
                <p>
                  <InlineCode>evaluateHydrationAlert</InlineCode>,{" "}
                  <InlineCode>evaluateHabitsAlerts</InlineCode>,{" "}
                  <InlineCode>evaluateTasksAlerts</InlineCode>,{" "}
                  <InlineCode>evaluateCalendarBlockingAlerts</InlineCode>, and{" "}
                  <InlineCode>AutomationEngine</InlineCode> escalate missed deadlines into{" "}
                  <InlineCode>HARD_BLOCK</InlineCode> alerts offline.
                </p>

                <h3 id="alt-verify">Verified Completion Invariant</h3>
                <Callout variant="destructive" title="Client + Server Enforcement">
                  <InlineCode>blockingAlertStateError()</InlineCode> rejects{" "}
                  <InlineCode>COMPLETED</InlineCode> unless the linked entity is terminal (
                  <InlineCode>DONE</InlineCode>, <InlineCode>COMPLETED</InlineCode>,{" "}
                  <InlineCode>TRIAGED</InlineCode>).
                </Callout>

                <h3 id="alt-override">Snooze Caps &amp; High-Friction Override</h3>
                <p>
                  Bypassing an active gate requires typing{" "}
                  <InlineCode>I ACKNOWLEDGE OVERRIDE</InlineCode> plus a reason of at least 10
                  characters.
                </p>
              </div>
            )}

            {current.id === "android" && (
              <div className="docs-section">
                <h3 id="and-blocker">spine-blocker: WindowManager &amp; AlarmManager</h3>
                <ul>
                  <li>
                    <strong>System Overlay:</strong> <InlineCode>SpineSystemOverlay</InlineCode>{" "}
                    renders <InlineCode>TYPE_ACCESSIBILITY_OVERLAY</InlineCode> directly via{" "}
                    <InlineCode>WindowManager</InlineCode>, bypassing Android 12–16 BAL blocks.
                  </li>
                  <li>
                    <strong>Scheduled Deadlines:</strong>{" "}
                    <InlineCode>SpineHardBlockAlarmReceiver</InlineCode> +{" "}
                    <InlineCode>AlarmManager</InlineCode> enforce 3-hour 0 ml hydration gates,
                    snoozes, habit cutoffs, and blocking tasks even when Spine is closed.
                  </li>
                  <li>
                    <strong>Reels, DNS VPN &amp; Admin:</strong> Detects Shorts/Reels, filters adult
                    domains via local <InlineCode>VpnService</InlineCode>, and locks tampering via{" "}
                    <InlineCode>DeviceAdminReceiver</InlineCode>.
                  </li>
                </ul>

                <h3 id="and-whitelist">Hardcoded Safety Whitelist</h3>
                <Callout variant="tip" title="Untouchable Emergency Access">
                  <InlineCode>SAFETY_WHITELIST_PACKAGES</InlineCode> guarantees Dialer, UPI/Banking,
                  Maps, Camera, Launchers, and Emergency SOS are never blocked.
                </Callout>

                <h3 id="and-widgets">spine-widgets: Zero-Private-Data Widgets</h3>
                <p>
                  Four native Android widgets render from <InlineCode>SpineWidgetStore</InlineCode>{" "}
                  with zero Vault secrets, journals, or raw INR amounts.
                </p>

                <h3 id="and-hooks">spine-live-surface &amp; spine-system-hooks</h3>
                <p>
                  Provides Android 16 <InlineCode>Notification.ProgressStyle</InlineCode> / OnePlus
                  Live Alerts, AutofillService, Share Sheet, and 5 Quick Settings Tiles.
                </p>
              </div>
            )}

            {current.id === "finance" && (
              <div className="docs-section">
                <h3 id="fin-invariant">Integer Paise &amp; 5 Account Classes</h3>
                <p>
                  Every INR value is stored as integer <strong>paise</strong> (
                  <InlineCode>1 INR = 100 paise</InlineCode>) across <InlineCode>ASSET</InlineCode>,{" "}
                  <InlineCode>LIABILITY</InlineCode>, <InlineCode>INCOME</InlineCode>,{" "}
                  <InlineCode>EXPENSE</InlineCode>, and <InlineCode>EQUITY</InlineCode>.
                </p>

                <h3 id="fin-sts">Daily Safe-to-Spend Formula</h3>
                <CodeBlock
                  title="formula · deterministic budget allowance"
                  code={`daily_safe_to_spend_paise =
  Math.floor((monthly_budget_paise - cycle_spent_paise - upcoming_fixed_bills_paise) / days_remaining)`}
                />

                <h3 id="fin-gmail">Gmail OAuth2 Polling &amp; Deduplication</h3>
                <p>
                  Polls bank/UPI alerts with SHA-256 deduplication via{" "}
                  <InlineCode>GMAIL_FINANCE_QUERY</InlineCode>.
                </p>
              </div>
            )}

            {current.id === "remote-mac" && (
              <div className="docs-section">
                <h3 id="mac-arch">Daemon Store &amp; WebSocket Protocol</h3>
                <p>
                  <InlineCode>apps/mac-daemon/</InlineCode> runs on port{" "}
                  <InlineCode>8787</InlineCode> with optional SQLite WAL persistence at{" "}
                  <InlineCode>MAC_DAEMON_DB_PATH</InlineCode> and WebSocket{" "}
                  <InlineCode>/api/v1/ws</InlineCode>.
                </p>

                <h3 id="mac-isolation">Vault &amp; Sync Isolation Guarantees</h3>
                <Callout variant="security" title="Strict Boundary">
                  Spine&apos;s DEK, Vault items, encrypted journals, and{" "}
                  <InlineCode>local_sync_outbox</InlineCode> are never transmitted to Remote Mac.
                </Callout>
              </div>
            )}

            {current.id === "oauth-guide" && (
              <div className="docs-section">
                <h3 id="oa-console">1. Create Google Cloud OAuth2 Credentials</h3>
                <p>
                  Enable the Gmail API (read-only) and Google Calendar API, and register{" "}
                  <InlineCode>/api/v1/finance/gmail/callback</InlineCode> and{" "}
                  <InlineCode>/api/v1/calendar/gcal/callback</InlineCode>.
                </p>

                <h3 id="oa-env">2. Configure Server Environment</h3>
                <CodeBlock
                  title=".env · google oauth2 + timezone"
                  code={`GMAIL_CLIENT_ID=your-client-id.apps.googleusercontent.com
GMAIL_CLIENT_SECRET=your-client-secret
SPINE_GCAL_TIMEZONE=Asia/Kolkata`}
                />

                <h3 id="oa-query">3. Customize Bank/UPI Search Query</h3>
                <p>
                  Override <InlineCode>GMAIL_FINANCE_QUERY</InlineCode> for your banks.
                </p>
              </div>
            )}

            {current.id === "ops-guide" && (
              <div className="docs-section">
                <h3 id="ops-backup">Database Backups &amp; .spinebackup Archives</h3>
                <CodeBlock
                  title="shell · nightly host backup"
                  code={`make backup-db
# Or on Android: Settings -> Data & Backup -> Export .spinebackup`}
                />

                <h3 id="ops-release">Lockstep Versioning &amp; GitHub Releases OTA</h3>
                <CodeBlock
                  title="shell · build & publish new android release"
                  code={`./scripts/bump-version.sh 1.0.2 20
./scripts/build-android-apk.sh
./scripts/publish-release.sh`}
                />

                <h3 id="ops-troubleshoot">Troubleshooting Android &amp; Docker Networking</h3>
                <Aside title="Android 13–16 Restricted Settings (Accessibility / Device Admin)">
                  Sideloaded APKs require enabling <strong>Allow restricted settings</strong> in
                  Android App Info (3-dot menu top-right) before Accessibility Service can be
                  toggled on.
                </Aside>
              </div>
            )}

            {current.id === "schema-ref" && (
              <div className="docs-section">
                <h3 id="sch-common">Universal Sync Columns</h3>
                <CodeBlock
                  title="sql · standard entity metadata columns"
                  code={`id             TEXT PRIMARY KEY,       -- UUIDv7
created_at_ms  INTEGER NOT NULL,
updated_at_ms  INTEGER NOT NULL,
deleted_at_ms  INTEGER NULL,           -- Soft-delete tombstone
version        INTEGER NOT NULL,       -- Optimistic concurrency counter
server_seq     INTEGER NULL            -- Monotonic per-user server sequence`}
                />

                <h3 id="sch-local">Local SQLite System Tables</h3>
                <p>
                  <InlineCode>sync_state</InlineCode>, <InlineCode>local_sync_outbox</InlineCode>,{" "}
                  <InlineCode>sync_conflicts</InlineCode>, <InlineCode>local_search_fts</InlineCode>
                  , and <InlineCode>automation_runs</InlineCode>.
                </p>

                <h3 id="sch-server">Server Platform Tables</h3>
                <p>
                  <InlineCode>users</InlineCode>, <InlineCode>accounts</InlineCode>,{" "}
                  <InlineCode>sessions</InlineCode>, <InlineCode>two_factors</InlineCode>,{" "}
                  <InlineCode>verifications</InlineCode>, <InlineCode>vault_keys</InlineCode>,{" "}
                  <InlineCode>sync_sequences</InlineCode>, and{" "}
                  <InlineCode>processed_mutations</InlineCode>.
                </p>

                <h3 id="sch-entities">
                  Interactive Entity Registry Explorer ({filteredEntities.length}/
                  {ENTITY_SPECS_CATALOG.length})
                </h3>
                <label className="docs-field" htmlFor="docs-entity-filter">
                  <span className="docs-field__label">Filter entity specs</span>
                  <span className="docs-search">
                    <Search size={15} className="docs-search__icon" aria-hidden="true" />
                    <input
                      id="docs-entity-filter"
                      type="search"
                      value={entityQuery}
                      onChange={(e) => setEntityQuery(e.target.value)}
                      placeholder="Tables, modules, or columns..."
                    />
                    <span className="docs-search__count" aria-hidden="true">
                      {filteredEntities.length}/{ENTITY_SPECS_CATALOG.length}
                    </span>
                  </span>
                </label>
                <div className="docs-table-wrap">
                  <table className="docs-table">
                    <thead>
                      <tr>
                        <th>Table</th>
                        <th>Module</th>
                        <th>FTS5</th>
                        <th>Columns</th>
                      </tr>
                    </thead>
                    <tbody>
                      {filteredEntities.map((spec) => (
                        <tr key={spec.table}>
                          <td>
                            <code>{spec.table}</code>
                          </td>
                          <td>{spec.module}</td>
                          <td>
                            <span
                              className={`docs-badge ${
                                spec.fts === "Indexed"
                                  ? "docs-badge--solid"
                                  : spec.fts === "Ciphertext Excluded"
                                    ? "docs-badge--muted"
                                    : ""
                              }`}
                            >
                              {spec.fts}
                            </span>
                          </td>
                          <td>
                            <span className="docs-columns">{spec.columns}</span>
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
                {filteredEntities.length === 0 && (
                  <p className="docs-empty">
                    No entity specs match &ldquo;{entityQuery.trim()}&rdquo;.
                  </p>
                )}
              </div>
            )}

            {current.id === "api-env-ref" && (
              <div className="docs-section">
                <h3 id="ref-api">Interactive HTTP API v1 Explorer</h3>
                <div className="docs-table-wrap">
                  <table className="docs-table">
                    <thead>
                      <tr>
                        <th>Method</th>
                        <th>Endpoint</th>
                        <th>Auth</th>
                        <th>Purpose</th>
                      </tr>
                    </thead>
                    <tbody>
                      {API_ENDPOINTS_CATALOG.map((ep) => {
                        const active = ep.path === activeEndpoint.path;
                        return (
                          <tr key={ep.path} className={active ? "is-selected" : undefined}>
                            <td>
                              <span className="method-badge">{ep.method}</span>
                            </td>
                            <td>
                              <button
                                type="button"
                                className="docs-endpoint"
                                aria-pressed={active}
                                onClick={() => setSelectedEndpoint(ep.path)}
                              >
                                {ep.path}
                              </button>
                            </td>
                            <td>
                              <span className="docs-badge docs-badge--muted">{ep.auth}</span>
                            </td>
                            <td>{ep.desc}</td>
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
                </div>

                {activeEndpoint.requestSample && (
                  <CodeBlock
                    title={`${activeEndpoint.method} ${activeEndpoint.path} · Request Body`}
                    code={activeEndpoint.requestSample}
                  />
                )}
                <CodeBlock
                  title={`${activeEndpoint.method} ${activeEndpoint.path} · Response JSON`}
                  code={activeEndpoint.responseSample}
                />

                <h3 id="ref-env">Server Environment Variables</h3>
                <div className="docs-table-wrap">
                  <table className="docs-table">
                    <thead>
                      <tr>
                        <th>Variable</th>
                        <th>Requirement</th>
                        <th>Default</th>
                        <th>Purpose</th>
                      </tr>
                    </thead>
                    <tbody>
                      {ENV_VARS_CATALOG.map((env) => (
                        <tr key={env.name}>
                          <td>
                            <code>{env.name}</code>
                          </td>
                          <td>
                            <span
                              className={`docs-badge ${
                                env.required === "Prod Required" ? "docs-badge--solid" : ""
                              }`}
                            >
                              {env.required}
                            </span>
                          </td>
                          <td>
                            <code>{env.defaultVal}</code>
                          </td>
                          <td>{env.purpose}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>

                <h3 id="ref-glossary">Canonical Domain Glossary</h3>
                <div className="docs-glossary">
                  {GLOSSARY_CATALOG.map((g) => (
                    <div className="docs-glossary__item" key={g.term}>
                      <strong className="docs-glossary__term">{g.term}</strong>
                      <p className="docs-glossary__definition">{g.definition}</p>
                      <span className="docs-glossary__avoid">Avoid: {g.avoid}</span>
                    </div>
                  ))}
                </div>
              </div>
            )}

            <nav className="docs-pager" aria-label="Chapter navigation">
              {prevChapter ? (
                <button
                  type="button"
                  className="docs-pager__btn"
                  onClick={() => setChapterId(prevChapter.id)}
                >
                  <span className="docs-pager__kicker">← Previous</span>
                  <span className="docs-pager__label">{prevChapter.label}</span>
                </button>
              ) : (
                <span />
              )}
              {nextChapter ? (
                <button
                  type="button"
                  className="docs-pager__btn docs-pager__btn--next"
                  onClick={() => setChapterId(nextChapter.id)}
                >
                  <span className="docs-pager__kicker">Next →</span>
                  <span className="docs-pager__label">{nextChapter.label}</span>
                </button>
              ) : (
                <span />
              )}
            </nav>
          </article>
        </div>

        <aside className="docs-toc" aria-label="On this page">
          <span className="docs-toc__label">On this page</span>
          <nav className="docs-toc__nav" aria-label="Sections in this chapter">
            {current.toc.map((item) => (
              <a key={item.id} href={`#${item.id}`}>
                {item.label}
              </a>
            ))}
          </nav>
        </aside>
      </div>
    </div>
  );
}
