import { KitScripts } from "../components/kit-scripts";

function ArrowIcon() {
  return (
    <svg className="m-arrow" viewBox="0 0 12 12" aria-hidden="true">
      <path className="m-arrow__stem" d="M1 6h8" />
      <path className="m-arrow__head" d="M4.5 2.5 8 6l-3.5 3.5" />
    </svg>
  );
}

function CheckIcon() {
  return (
    <svg viewBox="0 0 16 16" aria-hidden="true">
      <path d="m4.5 8.2 2.3 2.3 4.7-5" />
    </svg>
  );
}

export default function LandingPage() {
  return (
    <>
      <header className="nav nav--centre">
        <div className="wrap nav__bar">
          <a className="skip-link" href="#top">
            Skip to content
          </a>
          <a className="nav__logo" href="#top">
            Spine
          </a>
          <nav className="nav__links" aria-label="Main">
            <div className="nav__item">
              <a className="nav__link" href="#workspace">
                Workspace
              </a>
            </div>
            <div className="nav__item">
              <a className="nav__link" href="#modules">
                Modules
              </a>
            </div>
            <div className="nav__item">
              <a className="nav__link" href="#sync">
                Sync
              </a>
            </div>
            <div className="nav__item">
              <a className="nav__link" href="#privacy">
                Privacy
              </a>
            </div>
            <div className="nav__item">
              <a className="nav__link" href="#install">
                Install
              </a>
            </div>
          </nav>
          <div className="nav__actions">
            <a className="btn btn--primary" href="#install">
              Download Android APK
            </a>
          </div>
          <button className="nav__toggle" type="button" aria-expanded="false" aria-label="Menu">
            <svg width="18" height="18" viewBox="0 0 18 18" aria-hidden="true">
              <path
                d="M2 5h14M2 13h14"
                stroke="currentColor"
                strokeWidth="1.6"
                strokeLinecap="round"
              />
            </svg>
          </button>
        </div>
      </header>

      <main id="top">
        <section className="hero hero--split" data-enter="" aria-labelledby="hero-h">
          <div className="wrap">
            <div className="hero-text grid hero__grid">
              <div className="hero__text span-5">
                <p className="hero__kicker">
                  <span className="dot" aria-hidden="true" />
                  Spine v1.0.0 released for Android
                </p>
                <h1 id="hero-h">Self-hosted personal OS for Android</h1>
                <p className="hero__lead">
                  17 offline-first modules in one app: tasks, INR paise ledger, zero-knowledge
                  Vault, and encrypted journal syncing to your own Postgres server.
                </p>
                <div className="btn-row">
                  <a className="btn btn--primary" href="#install">
                    Download Android APK
                    <ArrowIcon />
                  </a>
                  <a className="btn btn--secondary" href="#sync">
                    Inspect sync architecture
                  </a>
                </div>
              </div>
              <div className="hero__media span-6 start-7">
                <div className="hero__ui-wrap">
                  <div className="ui ui-panel ui-checks" data-ui="checklist" data-ui-loop="">
                    <div className="ui-checks__head">
                      <div className="ui-title">Today &middot; Universal Inbox</div>
                      <span className="ui-spacer" />
                      <div className="ui-meta" data-checks-count="">
                        3 of 5
                      </div>
                    </div>
                    <div className="ui-checks__bar">
                      <i data-checks-bar="" style={{ "--k": 0.6 } as React.CSSProperties} />
                    </div>
                    <ul className="ui-checks__list">
                      <li className="ui-check is-done">
                        <span className="ui-check__box">
                          <CheckIcon />
                        </span>
                        <span className="ui-check__label">Triage HDFC UPI alert to INR Ledger</span>
                      </li>
                      <li className="ui-check is-done">
                        <span className="ui-check__box">
                          <CheckIcon />
                        </span>
                        <span className="ui-check__label">
                          Encrypt morning journal with Vault DEK
                        </span>
                      </li>
                      <li className="ui-check is-done">
                        <span className="ui-check__box">
                          <CheckIcon />
                        </span>
                        <span className="ui-check__label">Push delta outbox over Tailscale</span>
                      </li>
                      <li className="ui-check">
                        <span className="ui-check__box">
                          <CheckIcon />
                        </span>
                        <span className="ui-check__label">Review 2 spaced flashcards</span>
                      </li>
                      <li className="ui-check">
                        <span className="ui-check__box">
                          <CheckIcon />
                        </span>
                        <span className="ui-check__label">Export weekly .spinebackup archive</span>
                      </li>
                    </ul>
                  </div>
                </div>
                <div className="ly-float">
                  <div className="ly-float__row">
                    <span className="ly-live">SQLite WAL</span>
                    <span>0 ms offline</span>
                  </div>
                  <div className="ly-float__title">78 MB standalone APK &middot; Build 1</div>
                </div>
              </div>
            </div>
          </div>
        </section>

        <section className="section" id="workspace" aria-labelledby="workspace-h">
          <div className="wrap">
            <div className="section-head">
              <h2 id="workspace-h">
                One inbox for 17 modules.{" "}
                <span className="muted">Capture offline, triage with one tap.</span>
              </h2>
            </div>
            <div className="app-frame__wrap frame" data-visual="">
              <div
                className="ui ui-panel ui-win"
                data-ui="window"
                data-open="Pending"
                data-work="Triaging"
                data-done="Triaged"
              >
                <div className="ui-win__bar">
                  <span className="ui-dots" aria-hidden="true">
                    <i />
                    <i />
                    <i />
                  </span>
                  <span className="ui-win__crumb">
                    Spine <i>/</i> <b>Universal Inbox</b>
                  </span>
                  <span className="ui-spacer" />
                  <span className="ui-win__search" aria-hidden="true">
                    <svg className="ui-icon" viewBox="0 0 16 16" aria-hidden="true">
                      <circle cx="7" cy="7" r="4.5" />
                      <path d="m10.5 10.5 3 3" />
                    </svg>
                    <span className="ui-win__ph">FTS5 search</span>
                    <span className="ui-kbd">/</span>
                  </span>
                </div>
                <div className="ui-win__body">
                  <nav className="ui-win__side" aria-hidden="true">
                    <span className="ui-win__nav is-on">
                      <svg className="ui-icon" viewBox="0 0 16 16" aria-hidden="true">
                        <path d="M2.5 9h3l1 1.5h3l1-1.5h3" />
                        <path d="M2.5 9 4 3.5h8L13.5 9v3.5h-11z" />
                      </svg>
                      Inbox<em>6</em>
                    </span>
                    <span className="ui-win__nav">
                      <svg className="ui-icon" viewBox="0 0 16 16" aria-hidden="true">
                        <circle cx="8" cy="8" r="5.5" />
                        <path d="M8 5v3l2 1.5" />
                      </svg>
                      Today<em>4</em>
                    </span>
                    <span className="ui-win__nav">
                      <svg className="ui-icon" viewBox="0 0 16 16" aria-hidden="true">
                        <path d="m3.5 8.4 2.8 2.8 6.2-6.4" />
                      </svg>
                      Tasks<em>9</em>
                    </span>
                    <span className="ui-win__nav">
                      <svg className="ui-icon" viewBox="0 0 16 16" aria-hidden="true">
                        <rect x="3" y="3" width="10" height="10" rx="1.5" />
                      </svg>
                      Vault<em>42</em>
                    </span>
                    <span className="ui-win__label">Modules</span>
                    <span className="ui-win__nav">
                      <span className="ui-win__hash">#</span>Ledger INR
                    </span>
                    <span className="ui-win__nav">
                      <span className="ui-win__hash">#</span>Knowledge
                    </span>
                  </nav>
                  <div className="ui-win__main">
                    <div className="ui-win__cols" aria-hidden="true">
                      <span>Module</span>
                      <span>Captured item</span>
                      <span>Target</span>
                      <span>Age</span>
                    </div>
                    <ul className="ui-win__rows">
                      <li className="ui-win__row" data-row="">
                        <span className="ui-avatar" data-tone="1">
                          IN
                        </span>
                        <span className="ui-win__who">INR Ledger</span>
                        <span className="ui-win__sub">Debited Rs 480 via UPI at Swiggy</span>
                        <span className="ui-win__st is-done" data-st="">
                          Triaged
                        </span>
                        <span className="ui-win__age">2m</span>
                      </li>
                      <li className="ui-win__row" data-row="">
                        <span className="ui-avatar" data-tone="3">
                          KB
                        </span>
                        <span className="ui-win__who">Knowledge</span>
                        <span className="ui-win__sub">https://sqlite.org/pragma.html</span>
                        <span className="ui-win__st" data-st="">
                          Pending
                        </span>
                        <span className="ui-win__age">8m</span>
                      </li>
                      <li className="ui-win__row" data-row="">
                        <span className="ui-avatar" data-tone="4">
                          JB
                        </span>
                        <span className="ui-win__who">Job CRM</span>
                        <span className="ui-win__sub">Systems Engineer application</span>
                        <span className="ui-win__st" data-st="">
                          Pending
                        </span>
                        <span className="ui-win__age">14m</span>
                      </li>
                      <li className="ui-win__row" data-row="">
                        <span className="ui-avatar" data-tone="2">
                          VL
                        </span>
                        <span className="ui-win__who">Vault</span>
                        <span className="ui-win__sub">Rotate Postgres backup passphrase</span>
                        <span className="ui-win__st is-you" data-st="">
                          Encrypted
                        </span>
                        <span className="ui-win__age">1h</span>
                      </li>
                      <li className="ui-win__row" data-row="">
                        <span className="ui-avatar" data-tone="5">
                          HL
                        </span>
                        <span className="ui-win__who">Health</span>
                        <span className="ui-win__sub">Logged 68.4 kg and 2,250 ml water</span>
                        <span className="ui-win__st is-done" data-st="">
                          Triaged
                        </span>
                        <span className="ui-win__age">3h</span>
                      </li>
                    </ul>
                  </div>
                </div>
              </div>
            </div>
          </div>
        </section>

        <section className="section g2" id="modules" aria-labelledby="modules-h">
          <div className="wrap">
            <div className="group">
              <div className="section-head">
                <h2 id="modules-h">
                  4 core features.{" "}
                  <span className="muted">Built to run without a network connection.</span>
                </h2>
              </div>
              <div className="grid">
                <article className="card card--row card--open m-nolift span-6">
                  <h3>Encrypt Vault with AES-256-GCM</h3>
                  <p>
                    Passwords, TOTP codes, recovery notes, and journal entries encrypt on-device
                    with Argon2id and AES-256-GCM before sync.
                  </p>
                  <div className="panel">
                    <div className="stage stage--fade-b">
                      <div
                        className="at-rise fit"
                        style={
                          {
                            "--fit-max": "390px",
                            "--ax": "max(20px, 50% - 195px)",
                            "--ay": "36px",
                            "--ay-sm": "14px",
                          } as React.CSSProperties
                        }
                      >
                        <div className="ui ui-doc" data-ui="doc">
                          <article className="ui-doc__page">
                            <div className="ui-doc__label">Journal &middot; 2026-12-07</div>
                            <div className="ui-doc__title">Evening reflection</div>
                            <div className="ui-doc__text">
                              Stored locally as{" "}
                              <mark className="ui-doc__mark is-on">AES-256-GCM</mark> ciphertext.
                              Omitted from plaintext FTS5 indexing.
                            </div>
                            <div className="ui-doc__text">
                              Wrapped with{" "}
                              <mark
                                className="ui-doc__mark"
                                data-kind="Vault DEK"
                                data-msg="Argon2id 64 MiB key derivation."
                                data-where="packages/crypto"
                              >
                                master passphrase
                              </mark>{" "}
                              before hitting sync outbox.
                            </div>
                          </article>
                          <aside className="ui-doc__note ui-panel is-on" aria-live="polite">
                            <div className="ui-doc__kind">
                              <span className="ui-doc__dot" />
                              <span data-doc-kind="">Zero-knowledge</span>
                            </div>
                            <div className="ui-doc__msg" data-doc-msg="">
                              Server stores opaque ciphertext only.
                            </div>
                            <div className="ui-doc__where" data-doc-where="">
                              vault_items &middot; journal_entries
                            </div>
                          </aside>
                        </div>
                      </div>
                    </div>
                  </div>
                </article>
                <article className="card card--row card--open m-nolift span-6">
                  <h3>Track INR ledger in 100 paise units</h3>
                  <p>
                    Double-entry accounts, budgets, credit card cycles, and Gmail bank alert parsing
                    avoid floating-point rounding errors.
                  </p>
                  <div className="panel">
                    <div className="stage stage--fade-b">
                      <div
                        className="at-rise fit"
                        style={
                          {
                            "--fit-max": "390px",
                            "--ax": "max(20px, 50% - 195px)",
                            "--ay": "36px",
                            "--ay-sm": "14px",
                          } as React.CSSProperties
                        }
                      >
                        <div className="ui ui-notify" data-ui="notify">
                          <ul className="ui-notify__list" data-notify-list="">
                            <li className="ui-note">
                              <span className="ui-avatar ui-note__av" data-tone="1">
                                HD
                              </span>
                              <span className="ui-note__text">
                                <span className="ui-note__title">
                                  HDFC UPI debited<time>now</time>
                                </span>
                                <span className="ui-note__body">
                                  48,000 paise (Rs 480.00) posted
                                </span>
                              </span>
                              <span className="ui-btn ui-btn--sm ui-note__btn">Posted</span>
                            </li>
                            <li className="ui-note">
                              <span className="ui-avatar ui-note__av" data-tone="3">
                                SB
                              </span>
                              <span className="ui-note__text">
                                <span className="ui-note__title">
                                  Rent transfer<time>2d</time>
                                </span>
                                <span className="ui-note__body">2,400,000 paise matched rule</span>
                              </span>
                            </li>
                            <li className="ui-note">
                              <span className="ui-note__ico">
                                <svg className="ui-icon" viewBox="0 0 16 16" aria-hidden="true">
                                  <path d="m3.5 8.4 2.8 2.8 6.2-6.4" />
                                </svg>
                              </span>
                              <span className="ui-note__text">
                                <span className="ui-note__title">
                                  Monthly budget balanced<time>5d</time>
                                </span>
                                <span className="ui-note__body">Zero drift across 4 accounts</span>
                              </span>
                            </li>
                          </ul>
                        </div>
                      </div>
                    </div>
                  </div>
                </article>
              </div>
            </div>
            <div className="grid">
              <article className="card card--row card--open m-nolift span-6">
                <h3>Focus safety gates with 5 whitelisted apps</h3>
                <p>
                  Focus timers and Blocking Action Gates lock distracting screens while keeping
                  Dialer, UPI, Maps, Camera, and SOS reachable.
                </p>
                <div className="panel">
                  <div className="stage stage--fade-b">
                    <div
                      className="at-rise fit"
                      style={
                        {
                          "--fit-max": "390px",
                          "--ax": "max(20px, 50% - 195px)",
                          "--ay": "36px",
                          "--ay-sm": "14px",
                        } as React.CSSProperties
                      }
                    >
                      <div className="ui ui-panel ui-toggles" data-ui="toggles">
                        <div className="ui-head">
                          <svg
                            className="ui-icon ui-toggles__ico"
                            viewBox="0 0 16 16"
                            aria-hidden="true"
                          >
                            <path d="M8 1.8 13 4v3.6c0 3-2.1 5.4-5 6.6-2.9-1.2-5-3.6-5-6.6V4z" />
                            <path d="m5.8 8 1.6 1.6 3-3.2" />
                          </svg>
                          <div className="ui-title">Safety whitelist</div>
                          <span className="ui-spacer" />
                          <div className="ui-meta" data-tg-count="">
                            4 of 5 on
                          </div>
                        </div>
                        <ul className="ui-toggles__list">
                          <li className="ui-tg">
                            <span className="ui-tg__text">
                              <span className="ui-tg__label">Dialer and Emergency SOS</span>
                              <span className="ui-tg__sub">Always unlocked during focus</span>
                            </span>
                            <button
                              className="ui-switch is-on"
                              type="button"
                              role="switch"
                              aria-checked="true"
                              aria-label="Dialer and Emergency SOS"
                            >
                              <i />
                            </button>
                          </li>
                          <li className="ui-tg">
                            <span className="ui-tg__text">
                              <span className="ui-tg__label">UPI and Banking</span>
                              <span className="ui-tg__sub">Payments stay accessible</span>
                            </span>
                            <button
                              className="ui-switch is-on"
                              type="button"
                              role="switch"
                              aria-checked="true"
                              aria-label="UPI and Banking"
                            >
                              <i />
                            </button>
                          </li>
                          <li className="ui-tg">
                            <span className="ui-tg__text">
                              <span className="ui-tg__label">Social feeds</span>
                              <span className="ui-tg__sub">Blocked until Pomodoro ends</span>
                            </span>
                            <button
                              className="ui-switch"
                              type="button"
                              role="switch"
                              aria-checked="false"
                              aria-label="Social feeds"
                            >
                              <i />
                            </button>
                          </li>
                        </ul>
                      </div>
                    </div>
                  </div>
                </div>
              </article>
              <article className="card card--row card--open m-nolift span-6">
                <h3>Connected personal system across 17 modules</h3>
                <p>
                  Bidirectional wikilinks, reading flashcards, workout sets, job pipelines, and CRM
                  keep-in-touch reminders share one graph.
                </p>
                <div className="panel">
                  <div className="stage stage--fade-b">
                    <div
                      className="at-rise fit"
                      style={
                        {
                          "--fit-max": "390px",
                          "--ax": "max(20px, 50% - 195px)",
                          "--ay": "36px",
                          "--ay-sm": "14px",
                        } as React.CSSProperties
                      }
                    >
                      <div className="ui ui-panel ui-checks" data-ui="checklist">
                        <div className="ui-checks__head">
                          <div className="ui-title">Connected modules</div>
                          <span className="ui-spacer" />
                          <div className="ui-meta" data-checks-count="">
                            4 of 4
                          </div>
                        </div>
                        <div className="ui-checks__bar">
                          <i data-checks-bar="" style={{ "--k": 1 } as React.CSSProperties} />
                        </div>
                        <ul className="ui-checks__list">
                          <li className="ui-check is-done">
                            <span className="ui-check__box">
                              <CheckIcon />
                            </span>
                            <span className="ui-check__label">
                              Knowledge wikilinks and version snapshots
                            </span>
                          </li>
                          <li className="ui-check is-done">
                            <span className="ui-check__box">
                              <CheckIcon />
                            </span>
                            <span className="ui-check__label">
                              Workouts, hydration, macros, and sleep logs
                            </span>
                          </li>
                          <li className="ui-check is-done">
                            <span className="ui-check__box">
                              <CheckIcon />
                            </span>
                            <span className="ui-check__label">
                              Job pipeline stages and follow-up nudges
                            </span>
                          </li>
                          <li className="ui-check is-done">
                            <span className="ui-check__box">
                              <CheckIcon />
                            </span>
                            <span className="ui-check__label">
                              Weekly review snapshots and .spinebackup
                            </span>
                          </li>
                        </ul>
                      </div>
                    </div>
                  </div>
                </div>
              </article>
            </div>
          </div>
        </section>

        <section className="section ground-inverse" id="sync" aria-labelledby="sync-h">
          <div className="wrap grid grid--top">
            <div className="span-5 stack-4">
              <div className="section-head">
                <h2 id="sync-h">
                  Local SQLite to Postgres 16 sync.{" "}
                  <span className="muted">Delta outbox over Tailscale.</span>
                </h2>
              </div>
              <ul className="rows">
                <li>
                  <span className="rows__name">
                    Android SQLite WAL
                    <small>Local reads, writes, and FTS5 search offline</small>
                  </span>
                  <span className="rows__value">0 ms</span>
                </li>
                <li>
                  <span className="rows__name">
                    Delta Sync Outbox
                    <small>Batched mutations queued in local_sync_outbox</small>
                  </span>
                  <span className="rows__value">WAL</span>
                </li>
                <li>
                  <span className="rows__name">
                    Hono and Postgres 16
                    <small>Self-hosted sync API over Tailscale or Caddy</small>
                  </span>
                  <span className="rows__value">Docker</span>
                </li>
                <li>
                  <span className="rows__name">
                    Portable .spinebackup
                    <small>Encrypted archive export and restore</small>
                  </span>
                  <span className="rows__value">v1.0.0</span>
                </li>
              </ul>
            </div>
            <div className="span-6 start-7">
              <div className="panel">
                <div className="stage stage--fade-b">
                  <div
                    className="at-rise fit"
                    style={
                      {
                        "--fit-max": "420px",
                        "--ax": "max(20px, 50% - 210px)",
                        "--ay": "32px",
                        "--ay-sm": "14px",
                      } as React.CSSProperties
                    }
                  >
                    <div className="ui ui-panel ui-checks" data-ui="checklist">
                      <div className="ui-checks__head">
                        <div className="ui-title">Delta sync pipeline</div>
                        <span className="ui-spacer" />
                        <div className="ui-meta" data-checks-count="">
                          4 of 4
                        </div>
                      </div>
                      <div className="ui-checks__bar">
                        <i data-checks-bar="" style={{ "--k": 1 } as React.CSSProperties} />
                      </div>
                      <ul className="ui-checks__list">
                        <li className="ui-check is-done">
                          <span className="ui-check__box">
                            <CheckIcon />
                          </span>
                          <span className="ui-check__label">
                            Commit local mutation to SQLite WAL
                          </span>
                        </li>
                        <li className="ui-check is-done">
                          <span className="ui-check__box">
                            <CheckIcon />
                          </span>
                          <span className="ui-check__label">Push delta batch to Postgres 16</span>
                        </li>
                        <li className="ui-check is-done">
                          <span className="ui-check__box">
                            <CheckIcon />
                          </span>
                          <span className="ui-check__label">
                            Keep Vault and Journal as ciphertext
                          </span>
                        </li>
                        <li className="ui-check is-done">
                          <span className="ui-check__box">
                            <CheckIcon />
                          </span>
                          <span className="ui-check__label">Pull remote cursor updates</span>
                        </li>
                      </ul>
                    </div>
                  </div>
                </div>
              </div>
            </div>
          </div>
        </section>

        <section
          className="section statement"
          id="privacy"
          data-moment="word-highlight"
          aria-labelledby="privacy-h"
        >
          <div className="wrap stack-6">
            <div className="section-head">
              <h2 id="privacy-h">
                Privacy across 17 modules. <span className="muted">Zero cloud lock-in.</span>
              </h2>
            </div>
            <p className="mo-wh__text">
              Every Spine module reads and writes local SQLite first, encrypts Vault secrets and
              journal entries on your phone with <strong>Argon2id and AES-256-GCM</strong>, and
              syncs only ciphertext to your own Postgres server.
            </p>
            <ul className="rows">
              <li>
                <span className="rows__name">
                  Local SQLite WAL &amp; FTS5
                  <small>Core workflows run offline without any API key</small>
                </span>
                <span className="rows__value">On-device</span>
              </li>
              <li>
                <span className="rows__name">
                  Zero-knowledge Vault &amp; Journal
                  <small>Encrypted with Argon2id and AES-256-GCM before sync</small>
                </span>
                <span className="rows__value">Ciphertext</span>
              </li>
              <li>
                <span className="rows__name">
                  Portable .spinebackup archive
                  <small>Full encrypted export and restore in Settings</small>
                </span>
                <span className="rows__value">v1.0.0</span>
              </li>
            </ul>
          </div>
        </section>

        <section className="section" id="install" aria-labelledby="install-h">
          <div className="wrap grid grid--top">
            <div className="span-5 stack-4">
              <div className="section-head">
                <h2 id="install-h">
                  Install Spine v1.0.0 on your hardware.{" "}
                  <span className="muted">Docker Compose and Android APK.</span>
                </h2>
                <p className="t-lead">
                  Boot Postgres and the Hono sync server in one command, then install the 78 MB
                  v1.0.0 APK on Android and pair over Tailscale.
                </p>
              </div>
              <ul className="rows">
                <li>
                  <span className="rows__name">
                    Android APK
                    <small>v1.0.0 build 1 standalone</small>
                  </span>
                  <span className="rows__value">78 MB</span>
                </li>
                <li>
                  <span className="rows__name">
                    Sync backend
                    <small>Hono API and Postgres 16</small>
                  </span>
                  <span className="rows__value">Docker</span>
                </li>
              </ul>
              <div className="btn-row">
                <a
                  className="btn btn--primary"
                  href="https://github.com/MaarcusRenieroL/spine/raw/v1.0.0/releases/spine-v1.0.0-build1.apk"
                >
                  Download Android APK
                  <ArrowIcon />
                </a>
                <a className="btn btn--secondary" href="https://github.com/MaarcusRenieroL/spine">
                  View GitHub repository
                </a>
              </div>
            </div>
            <div className="span-6 start-7">
              <div className="panel">
                <div className="stage stage--fade-b">
                  <div
                    className="at-rise fit"
                    style={
                      {
                        "--fit-max": "520px",
                        "--ax": "max(20px, 50% - 260px)",
                        "--ay": "28px",
                        "--ay-sm": "14px",
                      } as React.CSSProperties
                    }
                  >
                    <div className="ui ui-panel ui-term" data-ui="terminal-run">
                      <div className="ui-term__head">
                        <span className="ui-dots" aria-hidden="true">
                          <i />
                          <i />
                          <i />
                        </span>
                        <span className="ui-term__title">spine/docker</span>
                        <span className="ui-meta">zsh</span>
                        <span className="ui-spacer" />
                        <span className="ui-chip ui-chip--plain ui-term__branch">v1.0.0</span>
                      </div>
                      <div className="ui-term__screen" data-term-screen="">
                        <div className="ui-term__track" data-term-track="">
                          <div className="ui-term__ln ui-term__cmd">
                            <span className="ui-term__cwd">~/spine</span>
                            <span className="ui-term__sig">$</span>
                            <span className="ui-term__typed" data-term-cmd="">
                              make up &amp;&amp; make logs
                            </span>
                          </div>
                          <div
                            className="ui-term__ln ui-term__meter"
                            data-term-out=""
                            data-term-meter=""
                          >
                            <span
                              className="ui-term__bar"
                              style={{ "--p": 1 } as React.CSSProperties}
                            >
                              <i />
                            </span>
                            <span className="ui-term__count" data-term-count="">
                              3 of 3 containers
                            </span>
                          </div>
                          <div
                            className="ui-term__ln ui-term__log"
                            data-term-out=""
                            data-term-step=""
                          >
                            <svg className="ui-term__tick" viewBox="0 0 16 16" aria-hidden="true">
                              <path d="m3.5 8.4 2.8 2.8 6.2-6.4" />
                            </svg>
                            <span className="ui-term__path">spine-postgres</span>
                            <span className="ui-term__n">healthy</span>
                            <span className="ui-term__t">5432</span>
                          </div>
                          <div
                            className="ui-term__ln ui-term__log"
                            data-term-out=""
                            data-term-step=""
                          >
                            <svg className="ui-term__tick" viewBox="0 0 16 16" aria-hidden="true">
                              <path d="m3.5 8.4 2.8 2.8 6.2-6.4" />
                            </svg>
                            <span className="ui-term__path">spine-server</span>
                            <span className="ui-term__n">healthy</span>
                            <span className="ui-term__t">3000</span>
                          </div>
                          <div
                            className="ui-term__ln ui-term__log"
                            data-term-out=""
                            data-term-step=""
                          >
                            <svg className="ui-term__tick" viewBox="0 0 16 16" aria-hidden="true">
                              <path d="m3.5 8.4 2.8 2.8 6.2-6.4" />
                            </svg>
                            <span className="ui-term__path">spine-web</span>
                            <span className="ui-term__n">healthy</span>
                            <span className="ui-term__t">8080</span>
                          </div>
                          <div
                            className="ui-term__ln ui-term__gap"
                            data-term-out=""
                            aria-hidden="true"
                          />
                          <div className="ui-term__ln ui-term__sum" data-term-out="">
                            <span className="ui-term__key">Version</span>
                            <span className="ui-term__val">1.0.0</span>
                            <span className="ui-term__dim">postgres</span>
                          </div>
                          <div
                            className="ui-term__ln ui-term__done"
                            data-term-out=""
                            data-term-done=""
                          >
                            <span className="ui-term__ok">
                              <svg viewBox="0 0 16 16" aria-hidden="true">
                                <path d="m4.5 8.3 2.4 2.4 4.6-5" />
                              </svg>
                            </span>
                            <b>Ready</b>
                            <span className="ui-term__dim">Tailscale sync active</span>
                          </div>
                          <div className="ui-term__ln ui-term__cmd" data-term-next="">
                            <span className="ui-term__cwd">~/spine</span>
                            <span className="ui-term__sig">$</span>
                            <span className="ui-term__typed" />
                            <i className="ui-term__caret" />
                          </div>
                        </div>
                      </div>
                    </div>
                  </div>
                </div>
              </div>
            </div>
          </div>
        </section>
      </main>

      <footer className="footer closing footer--statement" id="contact" aria-labelledby="close-h">
        <div className="wrap">
          <div className="closing__cta close--type">
            <div className="section-head">
              <h2 id="close-h">Download Android APK</h2>
              <p>Spine v1.0.0 build 1 (78 MB), MIT-style self-hosted personal OS.</p>
            </div>
            <a className="btn btn--primary btn--xl btn--wide" href="#install">
              Download Android APK
              <ArrowIcon />
            </a>
          </div>
          <div className="closing__links">
            <div className="grid">
              <div className="span-4 stack-4">
                <a className="nav__logo" href="#top">
                  Spine
                </a>
                <p className="footer__lede">
                  Local-first personal operating system for Android and self-hosted Postgres.
                </p>
              </div>
              <div className="span-2 footer__col">
                <h3>Product</h3>
                <ul>
                  <li>
                    <a href="#workspace">Workspace</a>
                  </li>
                  <li>
                    <a href="#modules">Modules</a>
                  </li>
                </ul>
              </div>
              <div className="span-2 footer__col">
                <h3>Architecture</h3>
                <ul>
                  <li>
                    <a href="#sync">Sync</a>
                  </li>
                  <li>
                    <a href="#privacy">Privacy</a>
                  </li>
                </ul>
              </div>
              <div className="span-2 footer__col">
                <h3>Release</h3>
                <ul>
                  <li>
                    <a href="#install">Android APK</a>
                  </li>
                  <li>
                    <a href="#install">Docker setup</a>
                  </li>
                </ul>
              </div>
              <div className="span-2 footer__col">
                <h3>Source</h3>
                <ul>
                  <li>
                    <a href="https://github.com/MaarcusRenieroL/spine">GitHub</a>
                  </li>
                  <li>
                    <a href="#top">Top</a>
                  </li>
                </ul>
              </div>
            </div>
            <div className="footer__legal">
              <span>&copy; 2026 Spine</span>
              <div className="socials" />
            </div>
          </div>
        </div>
      </footer>

      <nav className="actionbar" aria-label="Quick actions">
        <a className="btn btn--primary" href="#install">
          Download Android APK
        </a>
      </nav>

      <KitScripts />
    </>
  );
}
