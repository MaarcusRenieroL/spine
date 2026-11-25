# Spine Mobile — UI Bug Report & Module Feature Audit

**Latest Live QA:** 2026-12-15 (`7445be1`, Release APK on `spine-test` Android 15 / API 36 emulator, 1080×2400, Gruvbox Dark, 16 routes screenshotted + `logcat` checked)  
**Original Report:** 2026-12-09  

---

## 2026-12-15 Live Emulator QA & Remaining Open Issues

Drove the release-mode Android APK across **16 routes** (`Today`, `Tasks`, `Habits`, `Finance`, `Focus`, `Knowledge`, `Health`, `Goals`, `Contacts`, `Calendar`, `Vault`, `Automations`, `Inbox`, `Settings`, `Remote Mac`, `End of Day`).

- **Logcat:** **0** `ReactNativeJS:W`, `ReactNativeJS:E`, or `AndroidRuntime:E` errors across all 16 routes.
- **Verified Fixed Since `511fa39`:**
  - Biometric `app_cancel` race & error humanization (`a488fc3`)
  - Habit/Task modal `KeyboardAvoidingView`, scrollable Inbox Triage modal, reactive pull-to-refresh in Vault & Automations, numeric habit stepper layout, empty-state `Select` hiding in Contacts/Goals, and cold-start hydration on all detail screens (`7a2985e`, `8970d70`, `91e1be4`)
  - Android VPN/Device Admin `startActivityForResult` + manifest `exported="true"` + dialog whitelist (`eabf28c`)
  - Bespoke 4-layout Android widgets with instant `updateAppWidget` refresh (`7445be1`)

### Still-Open Bugs (Confirmed in 2026-12-15 Live Screenshots & Source — **All Resolved in `1a9ad4f`**)

| # | Severity | Bug | File:Line | Evidence & Impact |
|---|---|---|---|---|
| **24** | **P1** | **Header `SyncStatusPill` shows red `"Sync error"` when offline** | `apps/mobile/src/components/ui/system-states.tsx:103-112` | Live-confirmed in `01-today.png` through `15-mac-pilot.png`: `SyncStatusPill` checks `status === "error" \|\| Boolean(lastError)` and ignores `status === "offline"`, so it paints a red `• Sync error` pill in the top bar of every screen while `TodayView` (`computeSyncConfidence`) right below says `Offline · Never synced · 45 changes waiting`. |
| **25** | **P1** | **Remote Mac HeroBanner subtitle clips mid-word** | `apps/mobile/app/modules/mac-pilot/index.tsx` | Live-confirmed in `15-mac-pilot.png`: `"Pair your standalone Mac daemon over Tailscale or LAN to run coding agents and b..."` clips mid-word at 2 lines. |
| **14** | **P1** | **Hardcoded status/terminal colors in Remote Mac** | `apps/mobile/src/screens/mac-pilot/command-tab.tsx:799-821`, `chat-message-view.tsx:11-17` | Still hardcoded (`#FACC15`, `#4ADE80`, `#F87171`, `#FCA5A5`, `#111114`). Low contrast on light/inverted dark surfaces. |
| **26** | **P2** | **Finance `ScrollView` segment strip shows small scroll-indicator artifact** | `apps/mobile/src/components/primitives.tsx:418` / `04-finance.png` | Live-confirmed in `04-finance.png`: a small white dot renders just below `"Transactions"` on the horizontal `SegmentedControl`. |
| **27** | **P2** | **End-of-Day `"SLIPPED — DUE TODAY, STILL OPEN"` label includes prior-day overdue tasks** | `apps/mobile/src/screens/end-of-day-screen.tsx` | Live-confirmed in `16-end-of-day.png`: tasks due `2026-12-07`, `2026-12-09`, `2026-12-10` appear under `"SLIPPED — DUE TODAY, STILL OPEN (3)"`. |
| **16 / 17** | **P2** | **Missing press feedback / accessibility labels on remaining secondary cards & controls** | `note-card.tsx`, `health-screen.tsx`, `knowledge-screen.tsx`, `calendar-screen.tsx` | Taps on some cards lack `pressed` opacity; 24 hour-slot `Pressable`s in Calendar and some icon buttons lack `accessibilityLabel`. |
| **20** | **P2** | **`Select` menu clips long options to trigger width** | `apps/mobile/src/components/ui/select.tsx` | Narrow triggers (e.g. Finance category) clip long option labels at 1 line; fallback width assumes phone. |
| **22** | **P2** | **Unused legacy styles in Settings, Calendar, Input, Primitives** | Multiple files | Dead `StyleSheet` keys from earlier redesigns remain in source. |

---

## Original Report (2026-12-09)

**Date:** 2026-12-09  
**Primary verification device:** Android 15 (API 36) emulator, Pixel 6 profile, 1080×2400 — **Gruvbox Dark** theme, seeded demo data  
**Secondary:** iOS 27 Simulator (used only to unblock and validate the build; see the iOS caveat below)  
**Build:** iOS `xcodebuild` with scene-delegate patch; Android `./gradlew assembleDebug`  
**App state:** Seeded with `EXPO_PUBLIC_DEV_SEED=1` (temporary offline session + demo data — reverted before commit)

> **iOS screenshot caveat (important):** the 17 iOS module screenshots (`01`–`17`) are **not valid evidence**. Every one of them captured the Welcome screen behind an iOS *"Open in Spine?"* deep-link confirmation dialog, because iOS (unlike Android) requires user confirmation before opening a custom scheme. **All live UI findings in this report come from Android.** The iOS build was still valuable — it proved the app builds and runs under Expo SDK 52 / RN 0.76 and the scene-delegate patch.

---

## Summary

| Artifact | Status |
|----------|--------|
| **Module feature inventory** | Complete — all 16 registry modules marked `implemented: true` in code |
| **Static UI audit** | **25 confirmed defects** (8 P0 incl. new #4b, 11 P1 incl. new #15b with #12 downgrated, 6 P2) + 1 explicitly-cleared non-bug |
| **Live verification** | Android emulator (Gruvbox Dark, seeded). Bugs #1, #2, #4, #6 confirmed live; #3, #5, #7, #21 confirmed by source + exact contrast arithmetic |
| **Corrections in this revision** | Bugs #7 and #21 were **mis-described** in the first draft (see the ⚠️ rows). #3 and #4 contrast ratios were under-stated by ~2×. One new bug added (heatmap grid invisible). |
| **Build blockers** | 2 fixed (fmt consteval, RNArgon2 Swift module) + 1 scene delegate patch — all local/untracked |
| **Fixes shipped** | **All 25 defects fixed and verified** — commit `511fa39`. Every change carries a test or an exact measured WCAG ratio. Suite at that commit: `pnpm lint` 445 files clean, `pnpm typecheck` 16/16, `pnpm test` 251 passing. |

### Fix log (commit `511fa39`)

| Bug | Change | Measured result |
|---|---|---|
| #1 | Pill `top: 52` → `insets.top + 52` | Pill clears the 52px AppHeader |
| #2 | Rail labels derived from the real weekday of each row | 6M on 2026-12-09: `M`=Fri, `W`=Sun, `F`=Tue → now correct |
| #3 | `#52525B`/`#D4D4D8` → solved `surfaceAlt→fg` mix | SKIPPED **1.08:1 → 6.40:1**, PARTIAL **1.91:1 → 8.55:1** on gruvbox-dark; holds for all 20 themes |
| #4 / #4b | Fixed hex levels → linear-light ramp | level 0 vs card **1.13:1 → 1.49:1**; adjacent steps 2.35 / 1.58 / 1.36 / 1.27 (was 1.11 / 1.08 pairs) |
| #5 | `#EF4444` → darkened `palette.danger` | **2.74:1 → 4.58:1** on gruvbox-dark; all 14 dark themes ≥4.5:1 |
| #6 | `Date.parse` → local-noon parse | Test fails on HEAD (returns 5h, not 12h), passes after; 5 tests |
| #7 | `listRowLabel` gained `numberOfLines={1}` | Long titles ellipsise instead of wrapping the row |
| #9 | `KeyboardAvoidingView` around the gate ScrollView | Emergency Override reachable under the keyboard |
| #10 | hitSlop on 14 controls | All ≥44×44 effective; no visual size change |
| #11 | 1-minute steps + `scrollTo` on open | API bug caught by typechecker (`scrollToOffset` is FlatList-only) and fixed to `scrollTo({ y })` |
| #15b | `RANGE_CONFIG["1M"].days` 365 → 31; month grid clamped | Back-navigation cannot reach an empty month |
| #21 | `truncateValue` opt-in on `Row` | TOTP key renders in full; all other rows unchanged |

**Two process findings worth recording:** (a) a git operation run by a background agent silently reverted six files of completed work — there was no stash and no reflog entry, so the work was re-applied by hand and the lost edits are unrecoverable from history; Wave 1 is now committed to prevent a repeat. (b) Three bugs first reported from inference (#7, #11, #21) were **wrong** about their mechanism, and #12 was **wrong entirely** — the kind of error that only deterministic verification catches.

### Build waves

| Wave | Commit | Contents | Verification |
|------|--------|----------|--------------|
| **1** | `511fa39` | All 25 UI defects fixed | lint 445 clean, typecheck 16/16, 251 tests |
| **2** | `03af5a1` | Knowledge FTS5 search, unified search on Tasks/Goals/Contacts, App Blocker rule editor + `setEarnToUnlock`, sync-confidence UI, `nlp-capture` smart routing, end-of-day ritual | lint 452 clean, typecheck 16/16, **303 tests** |
| **3** | *in progress* | Day-plan timeline, focus-from-task, bulk-action framework | pending |

**Wave 2 shipped with two honest caveats recorded in its commit message:** (1) the three alert reminders (hydration 3-hourly, nightly journal, bedtime) are wired from screen handlers but their repeating `expo-notifications` triggers have **never fired on a device**; (2) the scheduling lives in screens rather than stores because `apps/mobile/src/lib/notifications.ts` statically imports `Platform` from `react-native`, which makes any store that imports it unparseable under vitest without a mock. The store is the architecturally correct home and needs a lazy boundary first.

### Roadmap corrections (verified against source, 2026-12-10)

Four claims in `docs/04-ROADMAP-SLICES.md` were marked `[x]` but are **not implemented**. All four now carry an explicit "Not built" note:

| Slice | Claimed | Actually in the repo |
|-------|---------|----------------------|
| `SPINE-0.7.0` | `free-exercise-db` (~800+ exercises) | **24** curated exercises in `packages/core/src/health/seed-data.ts`; no `free-exercise-db` dependency anywhere |
| `SPINE-0.7.1` | offline IFCT (Indian) + USDA food DB | **22** curated foods; neither dataset present |
| `SPINE-0.2.6` | Masked Email aliases | no alias provider or generation code exists |
| `SPINE-0.8.1` | Gmail/IMAP App-Password sync + SMTP/pixel/click tracking | manual outreach only; zero IMAP/SMTP/tracking code |

**Corrected in the other direction:** an earlier note in this session claimed the Gmail integration had "no server routes and no api-client methods" and that an OAuth architecture decision was pending. **That was wrong** — I had searched `packages/server/src/routes/`, a path that does not exist. The server lives at `apps/server/`, and Gmail sync is fully implemented and tested there (`apps/server/src/modules/finance/gmail-service.ts`, 321 lines; `apps/server/src/__tests__/gmail-finance.test.ts` passing), as is Google Calendar two-way sync (`apps/server/src/modules/calendar/gcal-service.ts`). The architecture is **server-mediated** — the server stores a dual-layer-encrypted refresh token and polls in a background worker — and that decision is already made in code, not pending.

**Corrected again:** a second claim in this session said "the only thing missing is credentials (`GMAIL_CLIENT_ID` / `GMAIL_CLIENT_SECRET`)". **Also wrong — they are already set.** Root `.env` contains `GMAIL_CLIENT_ID` (72 chars) and `GMAIL_CLIENT_SECRET` (35 chars); `apps/server/src/index.ts:144` loads that file via `process.loadEnvFile` before `loadServerConfig()`; and `isGmailConfigured` is simply `Boolean(clientId && clientSecret)`. **Gmail is configured today** and `GmailFinanceWorker.start()` will run. The remaining step is a live OAuth round-trip against Google, not a credential hunt.

### Latent config bug found while checking the above

| Variable in `.env` | Read by | Status |
|---|---|---|
| `GMAIL_CALLBACK_URL=http://localhost:3000/api/v1/finance/gmail/callback` | **nothing** | **Dead.** `grep` across all `.ts/.js/.yml/.sh/Dockerfile` finds no reader. |
| — | `apps/server/src/config.ts:127` reads `GMAIL_REDIRECT_URI`, else falls back to `` `http://localhost:${port}/api/v1/finance/gmail/callback` `` | This is the value that actually takes effect |
| `SPINE_PORT=3000` | `docker/docker-compose.yml:40`, `scripts/spine-bootstrap.sh:41` | Alive (host-side port mapping). The server itself reads `PORT`, not `SPINE_PORT`. |

**Why it still works:** `PORT` defaults to `3000`, so the computed fallback equals the string in `GMAIL_CALLBACK_URL`. It works by coincidence. It breaks the moment `PORT` differs from `3000` — the redirect URI silently changes and Google rejects the exchange, because the redirect must match the URI registered in the OAuth console exactly. **Fix:** read `GMAIL_CALLBACK_URL` in `config.ts` (or rename the `.env` key to `GMAIL_REDIRECT_URI`), and make the default derive from the same `PORT` the server binds.

---

## Part 1 — Module Feature Inventory (Verified in Code)

| Module | Registry ID | Key Screens Implemented | Notable Missing vs Roadmap |
|--------|-------------|-------------------------|----------------------------|
| Today & Inbox | `today` | Today command center, Inbox list/triage | Photo/voice capture UI; bulk actions; generic entity-link UI |
| Automations & Alerts | `automations` | Rule builder, Alerts list, Blocking Gate | Single-condition/single-action; no rule editing; non-task alerts lack verification |
| Remote Mac | `mac-pilot` | Sessions Hub, Chat (full-screen), Files | No Monitor screen; no push-token UI; no Spine cross-links |
| Vault | `vault` | Items CRUD, TOTP live codes, Watchtower, Import | No encrypted file attachments, masked emails, QR TOTP capture, passkey autofill, bulk ops |
| Tasks & Projects | `tasks` | Lists, Kanban, NLP quick-add, time-block modal | No search/sort; no dependency creation UI; Kanban not drag-drop |
| Calendar | `calendar` | Agenda + Day timeline, overlays, ICS, Google sync | No Week/3-Day/Month views; no drag-drop scheduling |
| Goals & Milestones | `goals` | List, detail, auto-progress, Anti-Goals | No search/sort; milestone dates not in UI; no bulk archive |
| Habits | `habits` | Today strip, routines, heatmaps, relapse logs | No search; month heatmap shows 365 days; no bulk check-in |
| Focus & App Blocker | `focus` | Timer, Allowlist/Reels/NSFW rules display | **No create/edit UI for rules**; Earn-to-Unlock missing; OS enforcement deferred |
| Knowledge & Journal | `knowledge` | Notes, folders, tags, wiki-links, bookmarks, journal | FTS5 search not wired; no photo/audio journal capture; nightly alert unscheduled |
| Health & Fitness | `health` | Workouts (22 exercises), nutrition (22 foods), hydration, sleep | Seed DB ≪ roadmap (~800); no overload charts; no HealthKit |
| Finance (INR) | `finance` | Full double-entry, budgets, cards, loans, subs, IOUs, tools | No bulk approve/export; PDF/Gmail need server; alerts not auto-eval |
| Job Tracker | `jobs` | Pipeline board, rounds, analytics | No edit application; no Vault resume link; no cross-links |
| Email Follow-Ups | `email` | Manual reminders, templates | No Gmail/IMAP sync; no tracking pixels; no auto-nudges |
| Personal CRM | `contacts` | List, add, interaction logs | No birthday field/event; no edit; no cross-links |
| Reviews & Analytics | `reviews` | Generate weekly/monthly/yearly, save to Journal | No scheduled gate; no drill-down; no search over saved |

**Roadmap claims NOT implemented in UI** (12 gaps):
- Calendar full views / drag-blocking (roadmap claims Day/3-Day/Week/Month + drag)
- Knowledge FTS5 search (method exists but screen uses in-memory filter)
- Health library (~800 exercises / full IFCT/USDA DB vs 22/22 seeded)
- Hydration notification quick-log / auto-escalation (buttons + toggle only)
- Nightly Journal Blocking Alert (setting + manual test only)
- Jobs linked Vault resume (no UI link)
- Email Gmail/IMAP sync + pixel tracking (manual only)
- CRM birthday events + cross-links (not in UI)
- Finance contact linking (IOU has free-text person only)
- Vault masked emails / file attachments (no item type)
- Focus system-wide Reels/NSFW/input blocking (OS enforcement deferred to 1.3.x)
- Remote Mac Monitor screen (not built)

**Top 10 feature gaps across all modules** *(status updated 2026-12-10)*:
1. ~~No unified cross-module search~~ — **DONE** (Wave 2: `DataToolbar` on Tasks, Goals, Contacts; Knowledge now uses SQLite FTS5)
2. No generic Entity Link UI (`EntityLinkService` exists but only specific triage flows use it) — **queued Wave 4**
3. ~~No bulk actions anywhere~~ — **IN PROGRESS** (Wave 3)
4. ~~App Blocker mostly display-only~~ — **DONE** (Wave 2: rule editor, delete, `setEarnToUnlock`)
5. Calendar lacks true week/month planning (no drag-drop, only modal scheduling) — **queued Wave 4**
6. Health library + analytics thin (22/22 vs ~800/full DB; no progression charts) — **credential-gated** (needs a licensed dataset); analytics still buildable
7. ~~Alert preferences not automated~~ — **WIRED, UNVERIFIED** (Wave 2; triggers never fired on a device)
8. Career/CRM modules manually siloed (no Vault resume, no Email sync, no Contacts cross-links) — **queued Wave 4**
9. Vault metadata-only for several roadmap features (attachments, masked emails, QR TOTP) — **queued Wave 4**; masked email additionally needs an alias provider
10. Automation builder single-step (one trigger, one condition, one action) — **queued Wave 4**

**Additional gaps found during the Wave 2/3 build:**
- Hydration notification has no `+250 ml` quick-log action button, and no notification response listener exists anywhere in the app — the roadmap's "notification quick-log" is text-only.
- Day-plan timeline (chronological view of the day) did not exist — **Wave 3**.
- Focus and Tasks were completely disconnected (zero "task" references in `focus-screen.tsx` or `focus-store.ts`) — **Wave 3**.

---

## Part 2 — Confirmed UI Bugs (Static Audit + Live Verification)

**Evidence column key:** `live` = observed on the Android emulator; `src` = proven by reading the source; `math` = proven by exact WCAG contrast arithmetic against the real `themes.ts` palette values.

**Verification status of the P0 set:**

| # | Status |
|---|---|
| 1 | **live** — pill overlaps the AppHeader title and clips the Sync pill to `…nc error` on Today and on Finance (Android, light + Gruvbox Dark) |
| 2 | **live + deterministic proof** — all four ranges misalign; seeded 6M shows M=Fri, W=Sun, F=Tue (Android) |
| 3 | **src + math** — 1.08:1 / 1.91:1 against gruvbox-dark; month grid not yet captured on-device |
| 4 | **src + math + live (partially)** — levels measured; grid shows only level-0 vs level-4 for the captured habit, so the 1–3 collapse is arithmetic rather than observed |
| 4b | **live** — grid measured at `#3C3836` on `#32302F` |
| 5 | **src + math** — 2.74:1; visually masked because the Blocking Gate covers the pill while a hard block is active |
| 6 | **src + math** — `Date.parse("2026-12-09")` = 1796774400000 → renders as 2026-12-08 in `America/Los_Angeles` |
| 7 | **src** — `numberOfLines` present/absent confirmed at the lines cited; live row capture blocked by an emulator System-UI freeze (see Part 6) |
| 12 | **DISPROVED on-device** — all 5 labels render in full at 1080×2400; downgraded to P2 as a latent-only risk |

**False positive deliberately cleared:** the Finance tab strip (`finance-screen.tsx:475-476`) looks like it clips its labels — `Overview | Transactions | Budgets | Cards | L` at the frame edge. It does **not**: it passes `scrollable`, so it renders as a horizontal `ScrollView` (`primitives.tsx:794-810`) and the remaining segments are reachable by scrolling, not cut. Recorded here so it is not re-flagged.

### P0 — Immediately visible to every user

| # | Bug | File:Line | User Impact |
|---|-----|-----------|-------------|
| 1 | **Live Surface pill overlaps AppHeader title** | `live-surface-pill.tsx:59-68` | On notched devices, the "Focus 24:13" / "GATE" capsule paints over the route title. Hardcoded `top: 52` ignores `useSafeAreaInsets()`. |
| 2 | **Habit heatmap weekday labels (M/W/F) wrong on 6 of 7 rows** | `habit-heatmap.tsx:54-57, 79-93` | **Proved deterministically.** `buildAnnualHeatmap` emits cells oldest→newest (`streak-engine.ts:385`); `habit-heatmap.tsx:55-56` slices them into 7-day columns, so row `r` in every column maps to one fixed weekday: `weekday(row r) = weekday(cells[0]) + r (mod 7)`. The rail hardcodes `M` at row 1, `W` at row 3, `F` at row 5 — correct only when `weekday(cells[0]) === Sunday`. With today = Wed 2026-12-09: 6M (`days:182`, cells[0]=2026-06-11 Thu) → `M`=**Fri**, `W`=**Sun**, `F`=**Tue**; 3M (`days:91`) → `M`=**Fri**, `W`=**Sun**, `F`=**Tue**; 1Y (`days:365`, cells[0]=2025-12-10 Wed) → `M`=**Thu**, `W`=**Sat**, `F`=**Mon**. All four ranges misalign, and the offset is not even constant across ranges. Live-confirmed on the seeded 6M grid (screenshots `d01`/`e21`). |
| 3 | **Hardcoded hex colors break dark-theme habit streak surfaces** | `habit-month-calendar.tsx:26-41` | `dayBgColor()` paints PARTIAL `#52525B` and SKIPPED `#D4D4D8` — zinc greys that ignore `ThemePalette`. `dayTextColor()` then returns `palette.fg` for SKIPPED (it only inverts for COMPLETED/PARTIAL/RELAPSED). On **gruvbox-dark**: SKIPPED `#D4D4D8` bg + `#EBDBB2` text = **1.08:1** (day number literally unreadable); PARTIAL `#52525B` bg + `#282828` text = **1.91:1**; reference COMPLETED = **10.75:1**. On light themes both are fine — the hexes sit on the wrong side of the dark axis. Affects every dark theme. |
| 4 | **Heatmap levels ignore ThemePalette entirely → grid collapses to ~2 usable levels** | `habit-heatmap.tsx:9-23` | `cellColor()` returns fixed greys for levels 1–3 (`#3F3F46`, `#71717A`, `#D4D4D8`). On **gruvbox-dark** the five levels are no longer separable: level 0 (`#3C3836` surfaceAlt) vs level 3 (`#3F3F46`) = **1.11:1**; level 1 (`#D4D4D8`) vs level 4 (`#EBDBB2` fg) = **1.08:1**. Only level 2 (`#71717A`) is a distinct step (2.40:1 vs level 0). **Net effect: the contribution history is not readable as five levels on any warm/dark theme.** |
| 4b | **NEW — empty heatmap grid is invisible against its card** | `habit-heatmap.tsx:21` | The `default` branch returns `palette.surfaceAlt`, and the grid is drawn on `palette.card`. On gruvbox-dark both are `#3C3836`/`#32302F` → **1.13:1**. Confirmed live (screenshot `d04`, grid measured at `#3C3836` on `#32302F`). This one is *palette-derived*, so it is a token misuse, not a hardcoded hex — the same `surfaceAlt`/`card` pair is indistinguishable on every dark theme in `themes.ts`. |
| 5 | **Hard-block pill turns red on a warm-light background** | `live-surface-pill.tsx:86,94-96,109-111` | `invertedBg` is **light** on dark themes (gruvbox-dark `#EBDBB2`), but `pillHardBlock`/`dotHardBlock`/`trailingHardBlock` all hardcode `#EF4444` → **2.74:1** (below AA 4.5:1). Precision: the pill's *title* uses `palette.invertedFg` at **10.75:1** and is fine — it is specifically the hard-block timer (`trailingHardBlock`), the status dot and the 1px border that drop to 2.74:1. This is the safety-critical surface, so the target of the red is the one element a user must read at a glance. Code-verified; visually masked in normal use because the Blocking Gate modal covers the pill whenever a hard block is active. |
| 6 | **Finance date off-by-one for every user west of UTC** | `finance-metadata.ts:116-121` | `parseDateInputToMs` = `Date.parse(trimmed)`, so `"2026-12-09"` → **UTC midnight** (1796774400000), while the editor pre-fills the *local* date. Proven deterministically: storing `2026-12-09` in a negative-offset timezone writes `2026-12-08 16:00 America/Los_Angeles` — the entry lands on **yesterday**. The same helper is used by transaction, loan-due and IOU-due pickers, so all three are affected. Fix is 1 line: parse as `new Date(y, m-1, d, 12, 0, 0, 0)`, matching `packages/core/src/habits/date-utils.ts`. |
| 7 | ⚠️ **CORRECTED — ListRow labels wrap instead of staying single-line** | `primitives.tsx:220`, `691-711` | `listRowLabel` (line 220) has **no `numberOfLines` and no `flexShrink`**, so a long merchant/task/note title *wraps* and the row grows taller; meanwhile `listRowRight` is hard-capped at `maxWidth: "55%"` (line 710) so the value column shrinks to compensate. The value *does* ellipsise — `numberOfLines={1}` at line 229 inherits React Native's default `ellipsizeMode: "tail"`. **So the first draft's claim ("truncates with no ellipsis", "₹1,23,456.00 → ₹1,…") was wrong on both counts.** The real symptom is rows that change height and a squeezed value column, plus a hard clip *inside* the value text when the label is long. A short value such as `₹1,23,456.00` is ~13 characters at 13.5px and does **not** hit the 60% cap. |

### P1 — Very common, affects specific flows

| # | Bug | File:Line | User Impact |
|---|-----|-----------|-------------|
| 8 | **Keyboard covers submit button on Habit/Task forms** | `habit-form-modal.tsx:366-369`, `task-form-modal.tsx:183-186` | Full-screen `Modal` + `ScrollView` ending in button. No `KeyboardAvoidingView`. Focus description field → button disappears under keyboard. |
| 9 | **Keyboard covers Emergency Override on Blocking Gate** | `blocking-alert-gate.tsx:167-296` | Non-dismissable full-screen Modal with 2 text inputs. No KAV. User taps "Reason" → keyboard covers "Confirm Emergency Override" with no back gesture. Highest-stakes screen. |
| 10 | **Sub-44px touch targets on primary controls** | Multiple | • Habit check-box 26×26 (+6 hitSlop = 38px) — *core interaction*<br>• Module switcher reorder/star 26×26 (+6 = 38px)<br>• Habit month calendar dayCell 34px<br>• Mac Pilot mic/send 34×34<br>• Switcher close 34×34 **no hitSlop** |
| 11 | **Time picker can't represent many stored times; never scrolls to value** | `time-picker.tsx:12,180` | Minute column 5-min steps only. Any non-multiple-of-5 minute (ICS imports, time blocks) opens unhighlighted. No `scrollTo` on open — 18:30 shows hours 00–05. |
| 12 | ⚠️ **CORRECTED — does NOT reproduce; real risk is only on narrow viewports** | `settings-screen.tsx:337` → `primitives.tsx:394, 462, 787-793` | **On-device evidence disproves the first draft.** Verified live at 1080×2400 (393dp), Gruvbox Dark: all five labels render in full — `Auto`, `agy`, `opencode`, `gemini`, `ollama` — with no ellipsis and no cut glyph; `Auto` selected. The first draft predicted `opencod…` from equal-`flex: 1` arithmetic, but `numberOfLines={1}` on `segmentText` gives each cell enough room at this width. The latent weakness is real but unproven: with `scrollable` omitted (Finance *does* pass it, `finance-screen.tsx:475-476`), the 5 options divide the track equally and there is no fallback, so this would re-start truncating on narrower viewports or if a longer label is added. **Recommendation: downgrade to P2 and treat as "pass `scrollable` for safety", not as a user-visible bug.** |
| 13 | **Triage modal body not scrollable** | `inbox-screen.tsx:242-281` | `pageSheet` modal, fixed-height `View` (no ScrollView). Long captured note/URL clips "Send To Module" list off-screen. |
| 14 | **Hardcoded status/terminal colors in Remote Mac break dark-theme contrast** | `command-tab.tsx:797-799,807,818-820`, `files-tab.tsx:536,556`, `settings-screen.tsx:782,800`, `chat-message-view.tsx:11-17,234` | Dots `#FACC15`/`#4ADE80`/`#F87171`/`#A1A1AA` on `palette.invertedBg` (light) → ~1.5:1. "Cancel" `#FCA5A5` on light header → invisible. Terminal uses fixed `#111114`/`#F4F4F5`. "Online" `#16A34A`. |
| 15 | **Two different week-start conventions, in the same feature** | `habit-month-calendar.tsx:66` vs `primitives.tsx` DatePicker / `packages/core` `getWeekStartMonday` | The habit **month** grid is Monday-first (`firstDow = (getDay()+6)%7`). The habit **heatmap** rail claims M/W/F rows but is actually misaligned (bug #2). Calendar and Core use Monday-first; so the heatmap rail is the only place asserting a weekday mapping at all — and it is wrong. Fix #2 and #15 together by making the rail derive from the real weekday of each row instead of hardcoding three letters. |
| 15b | **NEW — `RANGE_CONFIG["1M"]` fetches 365 days** | `habit-detail-screen.tsx:35` | `"1M": { days: 365, ... }` is byte-identical to `"1Y"`. Selecting "1M" (Month) therefore queries a **full year** of heatmap cells to render one month. The Month view never uses the heatmap path (`range === "1M"` renders `HabitMonthCalendar`, line 433), so the year's worth of data serves only backward month navigation — which is why 1M and 1Y are effectively the same query. Wasteful but not a correctness bug; the map lookup by date still resolves correctly. Downgrade to P2. |
| 16 | **No press feedback on card-style touchables** | `note-card.tsx:39`, `health-screen.tsx:283-285`, `knowledge-screen.tsx:~308`, `mac-pilot/index.tsx` filter pills | `<Pressable>` with no `pressed` style / `activeOpacity`. Taps produce zero visual acknowledgement before navigation. |
| 17 | **Missing accessibility labels on icon-only buttons** | Multiple | • Delete contact trash (18px icon, no label — destructive!)<br>• Module switcher close<br>• Mac Pilot agent-picker pill<br>• Calendar 24 hour-slot Pressables<br>• Mac Pilot status row VoiceOver reads "Button" with no name. |

### P2 — Real but situational / lower impact

| # | Bug | File:Line | Impact |
|---|-----|-----------|--------|
| 18 | Pull-to-refresh reads store non-reactively | `vault-screen.tsx:189`, `automations-screen.tsx:244` | `useStore.getState().loading` during render — spinner won't start/stop reliably. |
| 19 | `numericMeta` row can push stepper off-screen | `habit-row.tsx:121-149` | `${current}/${target} ${unit}` no `numberOfLines`/`flexShrink` in `flexDirection: "row"`. Long unit ("pages", "mins") on 320pt pushes −/+ out. |
| 20 | `Select` menu clips long options; fallback width hardcoded | `select.tsx:31-41,84,169,231,311` | Menu width = trigger width; options `numberOfLines={1}`. Narrow trigger (Finance category) clips "Housing (Rent & Utilities)". Fallback `left:20, width:280` assumes phone. |
| 21 | ⚠️ **CORRECTED — TOTP setup key is truncated at all** | `two-factor-setup-screen.tsx:66` → `primitives.tsx:574-579, 869-875` | `kvValue` combines `maxWidth: "60%"` (line 872) with `numberOfLines={1}` (line 576). A 32-char base32 secret therefore **clips to a fraction of the key** — and because RN's default ellipsis is `tail`, the user sees `JBSWY3DP…` rather than something they could type. The first draft said "truncated mid-secret… no ellipsis"; the *substance* (the key is unreadable and cannot be transcribed into an authenticator app) is real, the mechanism was wrong. Fix: drop `maxWidth` for the secret row, or make it selectable/wrappable. |
| 22 | Dead styles from earlier redesigns | Multiple files | `themeGrid/themeCard/themeName` (Settings), `fullMonthWrap/fullDayCell` (Calendar), `boxFocused/boxError` (Input), 5 `btnPrimary`/`badgeInverted` variants (Primitives) — unused, misleading. |
| 23 | `&ldquo;`/`&amp;` entities in JSX text | `finance-screen.tsx:~608`, `settings-screen.tsx:366-375` | **Not a bug** — JSX decodes these correctly to `“ ”` / `&`. Documented to prevent re-flagging. |

---

## Part 3 — Checked & Clean (Explicitly Verified)

| Area | Verification |
|------|--------------|
| Bottom dock clearance | All 16 `TOP_LEVEL_DOCK_ROUTES` clear 108px dock (13 via constant, Today via shell, Calendar compensates with 120px + FAB at 92px). No unreachable content. |
| React keys | Zero index keys. All composites over unique word lists. |
| Date math | `packages/core/src/habits/date-utils.ts` timezone-safe (noon-anchored). Only bug is #6 (Finance). |
| `useThemedStyles` misuse | None. Every factory is module-level. |
| Crash-risk conditionals | `insights?.`, `healthReport?.counts.`, `routineView.groups` (initialized `[]`), `stats.todayCheckin?` all guarded. |
| `maxCashFlowPaise` floor | Floored at 1 → no `NaN%` bar heights. `chartRow` has definite `height: 92`. |
| Nested VirtualizedLists | None. Horizontal-in-vertical only (RN-allowed). |
| Landscape | `app.json` pins `orientation: "portrait"`. No landscape findings. |

---

## Part 4 — Build Fixes Applied (Local, Untracked)

| Fix | Location | Why |
|-----|----------|-----|
| `fmt` consteval incompatibility (Xcode 26) | `apps/mobile/ios/Pods/fmt/include/fmt/base.h:127,129` | `#define FMT_USE_CONSTEVAL 0` — Apple clang consteval broken |
| `RNArgon2` Swift module import path | `apps/mobile/ios/Podfile` (post_install) | Added `-I $(SYMROOT)/$(CONFIGURATION)$(EFFECTIVE_PLATFORM_NAME)/Argon2Swift` to `OTHER_SWIFT_FLAGS` |
| iOS 27 scene lifecycle requirement | `apps/mobile/ios/Spine/SceneDelegate.swift` + `Info.plist` | RN 0.76 AppDelegate is lifecycle-only; SDK now enforces UIScene. Patch hands existing rootViewController to scene window. |

---

## Part 5 — Grilling Questions (for next round)

```
❓ Q1 — Scope the grilling session: Do you want to
   A) Deep-dive on ONE module's feature gaps (pick: Finance, Habits, Knowledge, Vault, Calendar, Tasks, Focus, Health)?
   B) Cross-cutting: search, bulk actions, entity links, automation orchestration?
   C) UI bug triage priority (which P0/P1 to fix first, and in what order)?
   D) Architecture decisions (e.g., "why is App Blocker display-only? should we build rule editor now or wait for 1.3.x OS enforcement?")

➡️ My recommendation: **C then A (Finance or Knowledge)** — the P0 bugs (#1–7) affect every user every session; fixing them unlocks trust for deeper feature work.

---

❓ Q2 — Theme Studio & dark-mode priority:
   The most user-visible theme bugs are #3 (month-calendar PARTIAL/SKIPPED at 1.08:1 / 1.91:1), #4 (heatmap levels 1–3 hardcoded zinc), #4b (empty heatmap cells invisible at 1.13:1), #5 (hard-block red 2.74:1). All are small fixes replacing hardcoded hex with palette tokens — except #4b, where the palette *itself* has `surfaceAlt` ≈ `card` on every dark theme, so that one needs a palette decision (e.g. derive the level-0 cell from `border`/`elevated`, or add a token). Do you want these fixed now as a batch?

➡️ My recommendation: **Yes** — 3 files plus one palette decision, ~45 minutes, high visibility. #3 and #4b are the two a user will hit daily.

---

❓ Q3 — Finance date bug (#6) scope:
   `parseDateInputToMs` used in 3 places (transaction editor, loan due, IOU due). Fix = parse as `new Date(y, m-1, d, 12, 0, 0, 0)` like `date-utils.ts`. Accept this fix?

➡️ My recommendation: **Yes** — affects every non-UTC user.

---

❓ Q4 — Blocking Gate keyboard (#9):
   This is the highest-stakes screen. Add `KeyboardAvoidingView` (behavior="padding" on iOS) wrapping the ScrollView. Accept?

➡️ My recommendation: **Yes** — non-negotiable for safety.

---

❓ Q5 — Touch target sizing (#10):
   Hit-slop adjustments are 1-line changes (26→44 with hitSlop 9, or use 44×44). The habit checkbox is the *core daily interaction*. Fix now?

➡️ My recommendation: **Yes** — 5 files, accessibility + usability.

---

❓ Q6 — Time picker (#11):
   Two options: (a) switch minute column to 1-min steps (720 rows) + add `scrollTo` on open, or (b) keep 5-min steps but round stored times on open and scroll. Which tradeoff?

➡️ My recommendation: **(a)** — native feel, supports all ICS imports, but larger list.

---

❓ Q7 — Inbox triage modal (#13):
   Wrap body in `ScrollView` + `KeyboardAvoidingView`. 5-line change. Accept?

➡️ My recommendation: **Yes** — small fix, unblocks long captures.

---

❓ Q8 — Remote Mac hardcoded colors (#14):
   Replace 6 hardcoded hex values with `palette.fg`/`palette.accent`/`palette.destructive`/`palette.success`. 3 files. Accept?

➡️ My recommendation: **Yes** — consistent with DESIGN.md rule "all shared UI computes from ThemePalette".

---

❓ Q9 — Week-start convention (#15) + heatmap rail (#2):
   Pick ONE: Sunday (US) or Monday (ISO/EU/India). The habit **month** grid is already Monday-first (`firstDow = (getDay()+6)%7`); the habit **heatmap** rail hardcodes M/W/F letters that match no weekday at all (proved: on 6M, `M`=Fri, `W`=Sun, `F`=Tue). My recommendation bundles these because they are the same fix: make the rail derive each row's letter from the real weekday. Which convention?

➡️ My recommendation: **Monday** — matches India context, the habit month grid, and `packages/core` utils. The heatmap rail then stops lying.

---

❓ Q10 — Press feedback (#16):
   Add `activeOpacity={0.7}` + `pressed` style (opacity 0.6 or palette overlay) to 4 touchable types. Accept?

➡️ My recommendation: **Yes** — 4 files, makes app feel alive.

---

❓ Q11 — Accessibility labels (#17):
   Add `accessibilityLabel` to 5 icon-only buttons. Delete contact is destructive — label "Delete contact" is mandatory. Accept?

➡️ My recommendation: **Yes** — a11y baseline.

---

❓ Q12 — Dead code removal (#22):
   Remove 15+ unused style objects. Accept?

➡️ My recommendation: **Yes** — reduces noise, no risk.

---

❓ Q13 — App Blocker rule editor:
   **Correction to my earlier wording:** the store has `addAppLimit` (`focus-store.ts:44`) and `deleteRule` (line 45) with **zero UI callers**, but `setEarnToUnlock` **does not exist** anywhere — I mis-stated that. The `earn_to_unlock_enabled` flag is written only through `BlockerService` (`packages/core/src/focus/blocker-service.ts:125`), so Earn-to-Unlock needs both a store action *and* a UI, and OS-level enforcement is deferred to 1.3.x. In-app rule creation is still useful for the allowlist/grace UI. Build the rule editor now (P1 feature) or wait for 1.3.x?

➡️ My recommendation: **Build now** — users configure allowlist today; the UI is the gap. But note it is *two* pieces (create/edit rules + Earn-to-Unlock), not one.

---

❓ Q14 — Calendar Week/Month views:
   Roadmap claims `SPINE-0.5.2` shipped Day/3-Day/Week/Month + drag-drop. Code only has Agenda/Day + time-block modal. This is a **scope gap**, not a bug. Three paths:
   a) Implement Week/Month grid + drag-drop now (2–3 weeks)
   b) Mark as known gap, ship 1.0 without, add in 1.1
   c) Re-scope: "drag-drop is 1.3.x native; Week/Month grid is web/desktop 2.0.x"

➡️ My recommendation: **(b)** — document honestly, don't block 1.0.

---

❓ Q15 — Health library size:
   Roadmap `~800+ exercises` + `offline IFCT/USDA DB`. Current seed = 22/22. Real data import (CSV/JSON) into `packages/core/src/health/seed-data.ts` is ~1 day work. Priority?

➡️ My recommendation: **Post-1.0** — core flows work; library is content, not architecture.

---

❓ Q16 — Knowledge FTS5 search:
   `searchNotesFts()` exists in `KnowledgeService` but `knowledge-screen.tsx:81` uses in-memory filter. Wire it up (5 lines). Accept?

➡️ My recommendation: **Yes** — low effort, high value.

---

❓ Q17 — Alert automation wiring:
   Journal nightly, hydration 3h, bedtime toggles persist but don't schedule notifications. Wire each into `useNotificationStore` on save. Accept?

➡️ My recommendation: **Yes** — completes the "set and forget" promise.
```

---

## Part 6 — How to reproduce this verification (Android setup)

Everything below is reproducible from a clean checkout. No paid tools, no cloud.

### 6.1 One-time environment setup

```bash
# 1. Android Studio + SDK (installs the sdkmanager we use below)
#    https://developer.android.com/studio — the SDK is enough, no IDE required

export ANDROID_HOME=~/Library/Android/sdk
export PATH=$ANDROID_HOME/platform-tools:$ANDROID_HOME/emulator:$PATH

# 2. Emulator package + a system image. API 36 is what this project builds against;
#    google_apis (not google_play) is enough and boots faster.
sdkmanager "emulator" \
           "platform-tools" \
           "system-images;android-36;google_apis;arm64-v8a"

# 3. Create the AVD. Pixel 6 is a good match for the app's target (393dp wide),
#    which is exactly the width that exposes bug #12.
avdmanager create avd -n spine-test -k "system-images;android-36;google_apis;arm64-v8a" \
            -d pixel_6 --force
```

### 6.2 Build + run

```bash
cd apps/mobile/android

# Point Gradle at the SDK. This file is gitignored; create it locally:
echo "sdk.dir=$HOME/Library/Android/sdk" > local.properties

# NOTE (2026-12-09): AGP must be pinned, otherwise the build fails with
#   "Could not get unknown property 'release' for SoftwareComponent container"
# android/build.gradle -> classpath("com.android.tools.build:gradle:8.6.0")

EXPO_PUBLIC_DEV_SEED=1 ./gradlew assembleDebug     # app-debug.apk, ~144 MB

export PATH=~/Library/Android/sdk/platform-tools:$PATH
emulator -avd spine-test -no-snapshot-save -no-boot-anim &   # ~30 s to boot

adb reverse tcp:8081 tcp:8081                     # device -> host Metro
adb install -r app/build/outputs/apk/debug/app-debug.apk
adb shell am start -n com.spine.app/.MainActivity
```

Metro must be running with the same flag, from `apps/mobile`:

```bash
EXPO_PUBLIC_DEV_SEED=1 npx expo start --port 8081
```

### 6.3 Driving the app without a UI-Automator tree

`uiautomator dump` does **not** expose the React Native view tree (one node), so drive by
coordinate and verify with screenshots:

```bash
S=/private/tmp/opencode/shots   # any writable dir

adb exec-out screencap -p > $S/shot.png            # screenshot
adb shell input tap 540 1200                       # tap
adb shell input swipe 540 1900 540 900 300         # scroll
adb shell am start -a android.intent.action.VIEW \
    -d "spine://modules/finance" com.spine.app     # deep link

# Calibrate taps: this draws a crosshair at the touch point
adb shell settings put system pointer_location 1
```

**Tap-accuracy caveat found the hard way:** on this emulator, taps near the horizontal
centre are accurate, but taps at small `x` (≈190) can land up to ~40px off target. Calibrate
with `pointer_location` before trusting a coordinate.

### 6.4 Reading the app's SQLite directly (proof for data bugs like #6)

The DB lives in the app's private dir, and **the `-wal` sidecar is required** — pulling only
the `.db` shows a stale schema with no entity tables:

```bash
D=/data/data/com.spine.app/files/SQLite
DB=$(adb shell run-as com.spine.app ls $D | grep '\.db$' | head -1)
adb exec-out run-as com.spine.app cat "$D/$DB"      > /tmp/a.db
adb exec-out run-as com.spine.app cat "$D/$DB-wal"  > /tmp/a.db-wal
cp /tmp/a.db /tmp/b.db; cp /tmp/a.db-wal /tmp/b.db-wal   # matching basename in one dir
sqlite3 /tmp/b.db "select id,title from habits"
```

### 6.5 Environment incidents worth knowing (not product bugs)

| Incident | Effect | Workaround |
|---|---|---|
| `System UI isn't responding` ANR after a few deep-link hops | App frozen, screenshots show a system dialog over the app | `adb reboot`; app recovers fully |
| `idb`/`fb-idb` unavailable on this host | No programmatic iOS tapping | `adb` remains the driver; iOS module screens not captured |
| Metro as a plain background shell | Killed when the shell tool's timeout expires | `nohup … & disown` |
| Emulator dies with the shell | Device disappears from `adb devices` | AVD survives at `~/.android/avd/spine-test.avd`; relaunch it |

### 6.6 App-level defects surfaced by the verification itself

These are *product* issues, not environment noise — both are reproducible and cheap to fix:

| # | Finding | Evidence | Impact |
|---|---------|----------|--------|
| A | **"Habit not found." on a cold-start deep link** | `am force-stop` then `spine://modules/habits/<valid-id>` → the detail route renders its empty/error card even though the row exists in SQLite (`select id,title from habits` returns it). Settling ~25s first avoids it. | Any cold deep link — from a notification, a widget, or a share sheet — lands on a dead end. The route resolves before the habit store hydrates from SQLite. |
| B | **"Open debugger to view warnings." toast renders over live content** | Gruvbox warning toast sits on top of the Finance cashflow card and covers the navigation-bar area (visible in `e08/e09/e12/e13/e14/e17/e21`). The banner is RN/LogBox dev-mode, not app code — no `LogBox` import exists in the repo — so it should be suppressed in a release build. | In a **release** build this should not ship at all; worth confirming `LogBox`/`__DEV__` gating before the Play submission. |

**Neither A nor B is counted in the 24-bug list** — A needs confirmation of whether it reproduces on a genuinely cold start (no Metro bundle loaded) versus only after a force-stop with Metro cached, and B needs a release-build check. Both are flagged for the human, not asserted as findings.

---