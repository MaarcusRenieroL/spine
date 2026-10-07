# Product

<!-- impeccable:product-schema 1 -->

## Platform

adaptive

## Users

Single self-hosted owner using Spine across mobile (iOS/Android), web, and desktop to manage daily execution, finances, knowledge, health, and digital discipline.

## Product Purpose

Unify a Second Brain, internal Trigger-Condition-Action automation engine, and strict Blocking Action Gate enforcement across 17 personal OS modules in one private, offline-first application.

## Positioning

Local-first SQLite WAL + zero-knowledge Argon2id/AES-256-GCM Vault running on a single-user self-hosted modular monolith, with an in-app blocking gate today and OS-level enforcement deferred to `SPINE-1.3.x`.

## Operating Context

Daily mobile and desktop check-ins, offline-capable capture & triage, Indian personal finance (INR paise), and strict self-control workflows.

## Capabilities and Constraints

- Monorepo: pnpm workspaces + Turborepo + Hono on Node 24 + SQLite (node:sqlite / expo-sqlite, WAL/FTS5) or PostgreSQL 16 + Expo SDK 52 (React Native 0.76, Expo Router) + React/Vite + a custom monochrome UI kit.
- Current scope is the `SPINE-0.1.x` backbone; domain modules and OS-level enforcement are roadmap items, not shipped features.
- Zero-knowledge Vault secrets and encrypted journals remain strictly client-encrypted.

## Product Principles

- Local-first and offline-capable across every module.
- Zero-knowledge privacy for Vault and encrypted journal entries.
- Clear scanability, keyboard/thumb ergonomics, and honest state feedback.
- Advanced `tablecn`-style search, sorting, and multi-facet filtering across all record views (full data tables on Web/Desktop; `DataToolbar` + bottom-sheet facets + removable chips on Mobile).
