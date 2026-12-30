# Spine Domain Glossary

Canonical vocabulary for Spine, a single-user, self-hosted, offline-first Personal Operating System.

## Platform, Sync & Onboarding

**Owner**:
The single user who owns and self-hosts a Spine server instance.
_Avoid_: Tenant, workspace admin, org user

**Local-Only Mode**:
First-run mode that stores all records in local SQLite without a server account, migrating them into the sync outbox when a server is later attached.
_Avoid_: Guest mode, demo mode, anonymous mode

**Server Pairing QR**:
A terminal-printed QR code encoding `{ serverUrl, setupToken }` (or `{ serverUrl }` if an **Owner** already exists) for one-tap mobile connection.
_Avoid_: Invite link, magic link

**Universal Inbox**:
The fast-capture staging queue for raw text, links, photos, or voice items awaiting one-tap triage into a module entity.
_Avoid_: Scratchpad, quick notes

**Entity Link**:
A typed bidirectional relation in `entity_links` connecting any two records across Spine modules.
_Avoid_: Backlink-only, foreign key

**Tour Stepper**:
An action-gated spotlight walkthrough (`TourProvider` + `<TourTarget>`) that locks `Next` until the user performs the target action, split into a Core Tour and per-module mini-tours.
_Avoid_: Onboarding wizard, static carousel

**Live Surface**:
The OS-level real-time capsule surface (iOS `ActivityKit` Dynamic Island + Lock Screen Live Activity, Android 16 `Notification.ProgressStyle` / OnePlus Live Alerts, and Android ≤15 ongoing notification fallback) reserved strictly for active **Blocking Action Gates** (`HARD_BLOCK`) and active **Focus Timers**, enforcing zero private data exposure.
_Avoid_: Notification banner, status bar widget

**Bottom Dock**:
The floating capsule navigation bar on top-level Spine mobile screens displaying **Today** and up to 3 pinned/starred modules (with live non-private status dots); all modules are opened via the top-left `AppHeader` switcher.
_Avoid_: Tab drawer, footer menu

**Theme Studio**:
The in-app palette switcher in Settings offering 20 curated open-source themes (listed in [DESIGN.md](./DESIGN.md#1-theme-architecture)) persisted locally via `useThemeStore`.
_Avoid_: Skin selector, color override

**Remote Mac**:
An optional, cleanly decoupled remote-control companion module (`/modules/mac-pilot`, short label `Remote`) connecting Spine mobile directly to a standalone Mac daemon over LAN/Tailscale for coding agents, file search/streaming, and Mac health monitoring; never touches Spine's **DEK** or sync outbox.
_Avoid_: Cloud bridge, Spine AI server, Mac Pilot

## Security & Vault

**DEK (Data Encryption Key)**:
The symmetric AES-256-GCM key that encrypts **Vault** items and encrypted **Daily Journal** entries, wrapped by the **Master Password** and **Vault Recovery Key**.
_Avoid_: Account password key, session secret

**Master Password**:
The zero-knowledge secret used strictly on-device to derive the key that unwraps the **DEK**; never sent to the server.
_Avoid_: Login password, PIN

**Vault Recovery Key**:
An offline 24-word / 32-character secret that independently wraps the **DEK** to recover **Vault** access if the **Master Password** is forgotten.
_Avoid_: Account backup codes

**Account Backup Codes**:
Eight single-use recovery codes for bypassing account 2FA lockout; separate from the **Vault Recovery Key**.
_Avoid_: Recovery phrase, vault recovery

**Watchtower**:
The scheduled client-side **Vault** audit that computes a 0–100 health score across weak, reused, stale, breached (HIBP k-anonymity), and expiring items or documents.
_Avoid_: Security scanner

## Discipline & Execution

**Blocking Alert**:
An alert wired to the **Action Gate** that cannot be dismissed until its underlying action is verified complete or a high-friction override is executed.
_Avoid_: Push notification, toast, reminder

**Action Gate**:
The full-screen non-dismissible enforcement modal (in-app today; OS-level in `SPINE-1.3.x`) triggered by a **Blocking Alert**, subject to the **Safety Whitelist**.
_Avoid_: Paywall, lock screen

**Safety Whitelist**:
The untouchable set of essential apps and actions (Dialer, UPI/Banking, Maps, Camera, Emergency SOS) that **Action Gate** and **Allowlist Blocker** rules can never block.
_Avoid_: Default allowlist

**Allowlist Blocker**:
A default-deny app blocker that blocks all non-whitelisted apps once the user's **Weekly Grace Allowance** is exhausted.
_Avoid_: Blacklist blocker

**Phone Lockdown**:
Full-phone OS-level enforcement mode that locks Home Launchers, Settings, notification shade, and all non-emergency apps while keeping the **Safety Whitelist** (Dialer, UPI/Banking, Maps, Camera, Emergency SOS) accessible on the native Safety Dock.
_Avoid_: Brick mode, kiosk mode

**XP Bank**:
The spendable balance of experience points (`totalEarnedXp - spentXp`) earned deterministically from Habits, Tasks, Focus sessions, and Health actions.
_Avoid_: Coins, points wallet

**Unlock Pass**:
A timed, OS-enforced exception (`15m`, `30m`, `60m`) purchased from the **XP Bank** for a specific Android package, automatically re-locking the app when its countdown expires.
_Avoid_: Grace token, bypass ticket

**Daily XP Tiers**:
Daily XP milestone thresholds (`50`, `120`, `220 XP`) tracked in the XP HUD to reflect daily discipline progression.
_Avoid_: Daily goals, battle pass

## Finance (INR)

**Paise**:
The canonical integer unit (`1 INR = 100 paise`) used for all stored monetary amounts in Spine's double-entry ledger.
_Avoid_: Float rupee, decimal currency

**Ledger Entry**:
A balanced double-entry transaction across `ASSET`, `LIABILITY`, `INCOME`, `EXPENSE`, and `EQUITY` accounts, populated manually or via **Gmail Ingestion** and CSV import.
_Avoid_: Expense log, receipt

**Daily Safe-to-Spend**:
The remaining unspent monthly budget divided by days left in the cycle, adjusted for fixed bills and EMIs.
_Avoid_: Daily allowance, cash balance

**Gmail Ingestion**:
Automated parsing of bank/UPI transaction emails via the server's Google OAuth2 Gmail polling worker (or inbound email webhooks / optional IMAP fallback) with SHA-256 deduplication.
_Avoid_: SMS listener, bank scraping
