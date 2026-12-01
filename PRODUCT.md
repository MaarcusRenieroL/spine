# Product

<!-- impeccable:product-schema 1 -->

## Platform

mobile-first (Android daily driver via local APK + iOS via Mac Simulator; Web and Tauri Desktop deferred to `SPINE-2.x`)

## Users

Single self-hosted owner using Spine across Android and iOS to manage daily execution, finances, knowledge, health, and digital discipline in one app, with effortless one-command self-hosting for anyone else who deploys their own instance.

## Product Purpose

Unify a Second Brain, internal Trigger-Condition-Action automation engine, and strict Blocking Action Gate enforcement across 17 personal OS modules in one private, offline-first application so the owner never has to juggle fragmented apps.

## Positioning

Local-first SQLite WAL + zero-knowledge Argon2id/AES-256-GCM Vault running on a single-user self-hosted modular monolith, with an in-app blocking gate today (preserving an untouchable Safety Whitelist for Dialer, UPI/Banking, Maps, Camera, and Emergency SOS) and OS-level enforcement in `SPINE-1.3.x`.

## Operating Context

Daily mobile check-ins, offline-capable capture & triage, Indian personal finance (INR paise via Gmail OAuth2 polling, CSV, and manual entry), two-way Google Calendar sync, and strict self-control workflows.

## Capabilities and Constraints

- Monorepo: pnpm workspaces + Turborepo + Hono on Node 24 + SQLite (`node:sqlite` / `expo-sqlite`, WAL/FTS5) or PostgreSQL 16 + Expo SDK 52 (React Native 0.76, Expo Router) + React/Vite + a custom monochrome UI kit.
- Current shipped scope: `SPINE-0.1.x` backbone, `SPINE-0.2.x` Vault, `SPINE-0.3.x` INR Finance core, `SPINE-0.4.x` Habits/Focus/Digital Wellbeing, and `SPINE-0.5.x` Tasks, Projects, Calendar & Goals; `SPINE-0.6.x` (Knowledge Base & Journal) through `SPINE-0.8.x` march sequentially, followed by OS-level native features (`SPINE-1.x`), Web/Desktop (`SPINE-2.x`), and opt-in AI (`SPINE-3.x`).
- Zero-knowledge Vault secrets and encrypted journals remain strictly client-encrypted and off-limits to server workers and future AI.
- Core workflows remain 100% deterministic and offline-capable without any LLM or API key.
- Optional **Remote Mac** module (`/modules/mac-pilot`) connects directly to the owner's standalone Mac daemon over LAN/Tailscale without touching Spine's Vault or sync server.
- Onboarding & setup: One-command macOS (`brew`) / Linux (`apt`) bootstrap with terminal QR server pairing (`{ serverUrl, setupToken }`), 60-second Local-Only or paired entry, just-in-time Vault/2FA prompts, and action-gated `TourProvider` walkthroughs.

## Product Principles

- Local-first and offline-capable across every module.
- Zero-knowledge privacy for Vault and encrypted journal entries.
- Clear scanability, keyboard/thumb ergonomics, and honest state feedback.
- Easy-going setup: one command to bootstrap the host, one scan or tap to enter the app.
- Advanced `tablecn`-style search, sorting, and multi-facet filtering across all record views (full data tables on Web/Desktop; `DataToolbar` + bottom-sheet facets + removable chips on Mobile).
