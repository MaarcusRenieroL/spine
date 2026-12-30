# DESIGN.md — Spine Visual & UX System

Spine follows a **Solo Leveling / Cyber System RPG HUD** aesthetic (defaulting to **Solo System**) with 21 switchable themes, designed for fast, motivating daily execution on mobile.

## 1. Theme Architecture

Themes live in [themes.ts](./apps/mobile/src/theme/themes.ts), per-module semantic accents live in [module-accents.ts](./apps/mobile/src/theme/module-accents.ts) (`getModuleAccent(moduleId, isDark)`), and theme state persists locally via [theme-store.ts](./apps/mobile/src/state/theme-store.ts) (`useThemeStore`, `useThemePalette()`, and `useThemedStyles(factory)` in [bw.ts](./apps/mobile/src/theme/bw.ts)). All screens, modals, pickers, shared UI primitives, `AppHeader`, `BottomTabBar`, `ModuleSwitcherModal`, and inverted hero cards (`invertedFgMuted`, `invertedBorder`, `invertedSurface`) compute styles dynamically from `ThemePalette`.

Supported presets in **Settings → Theme Studio** (selected via `<Select>` dropdown with a 3-swatch preview bar):
1. **Solo System** (default) — `#04070E` void obsidian, `#0C1528` cyber navy surfaces, `#00F0FF` electric cyan HUD glow.
2. **Monochrome Light** — `#FFFFFF` canvas & cards, `#0A0A0A` obsidian accents.
2. **Monochrome Dark** — `#07080A` obsidian canvas, `#11141B` surfaces, `#181C26` elevated cards, `#34D399` emerald accents.
3. **Gruvbox Dark** — `#282828` warm earth, `#32302F` surfaces, `#FE8019` orange accents.
4. **Gruvbox Light** — `#FBF1C7` warm paper, `#F9F5D7` surfaces, `#AF3A03` rust accents.
5. **Catppuccin Mocha** — `#1E1E2E` slate, `#242437` cards, `#CBA6F7` mauve highlights.
6. **Catppuccin Macchiato** — `#24273A` twilight slate, `#2B2F44` cards, `#C6A0F6` mauve highlights.
7. **Catppuccin Frappé** — `#303446` medium slate, `#383C50` cards, `#CA9EE6` mauve highlights.
8. **Catppuccin Latte** — `#EFF1F5` daylight, `#FFFFFF` cards, `#8839EF` violet highlights.
9. **Tokyo Night** — `#1A1B26` deep indigo, `#24283B` surfaces, `#7AA2F7` neon blue highlights.
10. **Tokyo Night Storm** — `#24283B` stormy navy, `#292E42` surfaces, `#7AA2F7` neon blue highlights.
11. **Tokyo Night Day** — `#E1E2E7` crisp daylight, `#F2F3F7` surfaces, `#2E7DE9` cobalt highlights.
12. **Nord** — `#2E3440` polar night, `#3B4252` surfaces, `#88C0D0` frost cyan highlights.
13. **Dracula** — `#282A36` dark violet, `#303341` surfaces, `#FF79C6` pink highlights.
14. **Solarized Dark** — `#002B36` deep teal, `#073642` surfaces, `#268BD2` blue highlights.
15. **Solarized Light** — `#FDF6E3` warm parchment, `#FFFBF0` surfaces, `#268BD2` blue highlights.
16. **One Dark** — `#282C34` slate, `#2C313C` surfaces, `#61AFEF` sky blue highlights.
17. **Rosé Pine** — `#191724` pine dark, `#1F1D2E` surfaces, `#EBBCBA` rose highlights.
18. **Rosé Pine Dawn** — `#FAF4ED` sunlit clay, `#FFFAF3` surfaces, `#D7827E` rose highlights.
19. **Kanagawa** — `#1F1F28` sumi ink, `#2A2A37` surfaces, `#7E9CD8` wave blue highlights.
20. **Everforest Dark** — `#2D353B` warm sage, `#343F44` surfaces, `#A7C080` moss green highlights.

## 2. Core Layout Patterns

- **`AppHeader`** ([app-header.tsx](./apps/mobile/src/components/app-header.tsx)): Generic persistent top bar rendered once in `RootLayout` across all `TOP_LEVEL_DOCK_ROUTES` (`[S]` squircle module switcher trigger + route title on the left; `SyncStatusPill` + circular Settings action pill on the right).
- **`HeroBanner`** ([hero-banner.tsx](./apps/mobile/src/components/ui/hero-banner.tsx)): Tactile luxury summary banner (`borderRadius: 24`, `padding: 20`) with per-module `accentColor` top-edge rail, live-dot pill kicker, `26px` display title, optional right action pill, and recessed glass `TABULAR_NUMS` metric tiles.
- **HUD Kit & RPG Mechanics** ([components/hud](./apps/mobile/src/components/hud), [rank.ts](./apps/mobile/src/components/hud/rank.ts), [rpg-widgets.tsx](./apps/mobile/src/components/hud/rpg-widgets.tsx)): The Solo Leveling / Cyber System screen layer used across all 17 modules, Vault security screens, and Auth/Onboarding flows. Includes `HudHero` (4 neon corner brackets, layered radial aura, pulsing `SYSTEM ONLINE` beacon, Hunter Rank crest `E`→`MONARCH`, streak multiplier, 16-segment glowing XP bar, and stat tiles), `DailyBossCard` (daily raid boss HP bar + damage dealt), `RpgAttributesCard` (live 6-stat `STR/INT/DIS/WLT/CHA/VIT` + `PWR` status window), `HudCard` (layered neon left-rail bleed + corner ticks), `StatTile`, segmented `ProgressBar`, `ChipRow`, `HudEmpty`, `BottomSheet`, `DataTable` + `CellText`, `+XP` bounty pills on `TaskRow` and `HabitRow`, and a full-screen `LEVEL UP!` celebration modal in [xp-toast-banner.tsx](./apps/mobile/src/components/xp/xp-toast-banner.tsx).
- **Core UI Primitives** ([card.tsx](./apps/mobile/src/components/ui/card.tsx), [button.tsx](./apps/mobile/src/components/ui/button.tsx), [badge.tsx](./apps/mobile/src/components/ui/badge.tsx), [input.tsx](./apps/mobile/src/components/ui/input.tsx), [primitives.tsx](./apps/mobile/src/components/primitives.tsx)): `borderRadius: 20` cards & list groups with subtle top-edge light highlights (`rgba(255,255,255,0.08)` in dark themes), `46px` buttons with `accent` and `danger` variants, pill `Badge` tones (`default`, `accent`, `success`, `warning`, `danger`), recessed `Input` boxes with `1.5px` focused accent rings, and floating-thumb `SegmentedControl`.
- **Tactile Cyber-Minimal Bento & XP HUD** ([today-screen.tsx](./apps/mobile/src/screens/today-screen.tsx), [xp-hud-card.tsx](./apps/mobile/src/components/xp/xp-hud-card.tsx), [xp-toast-banner.tsx](./apps/mobile/src/components/xp/xp-toast-banner.tsx)): `Today` pairs an elevated `XpHudCard` (Level, Rank, XP bar, Streak multiplier, Available XP Bank) with a 2×2 tactile bento grid (`Phone Shield`, `XP Unlock Shop`, `Deep Focus`, `Universal Inbox`) featuring tinted squircle icon badges and global `+XP` / `LEVEL UP` toast notifications.
- **Native Lockdown Shield & Safety Dock** ([SpineSystemOverlay.kt](./apps/mobile/modules/spine-blocker/android/src/main/java/com/spine/blocker/SpineSystemOverlay.kt)): Full-screen dark enforcement overlay displaying the live XP HUD pill and, during Full-Phone Lockdown, replacing "Go Home" with a 4-button **Emergency Safety Dock** (`Dialer`, `Maps`, `Camera`, `SOS`).
- **`BottomTabBar`** ([bottom-tab-bar.tsx](./apps/mobile/src/components/bottom-tab-bar.tsx)): Floating capsule dock (`borderRadius: 28`, `maxWidth: 420`) with top-edge light rim, `Animated.spring` sliding pill, non-private live micro-badges, accent-rimmed Cortex orb, and `BOTTOM_DOCK_CLEARANCE = 108`. Shown only on `TOP_LEVEL_DOCK_ROUTES`; automatically hidden on detail/chat sub-routes.
- **`ModuleSwitcherModal`** ([module-switcher.tsx](./apps/mobile/src/components/module-switcher.tsx)): 2×2 Quick Jump bento grid (`Today`, `Inbox`, `End of Day`, `Settings`), reorderable pinned dock slots, and grouped module directory with per-module tinted squircle icon badges (`getModuleAccent`).
- **Sessions Hub → Full-Screen Chat + Files** (`/modules/mac-pilot` → `/modules/mac-pilot/chat` & `/modules/mac-pilot/files`): Hub lists `Workspaces` + date-grouped sessions (`Today`, `Yesterday`, `Previous 7 Days`, `Older`) with the Bottom Dock; tapping a session pushes a full-screen chat with the composer flush at the bottom edge. Files & Media maintains a folder navigation back-stack (`historyStack` + `BackHandler`) so Back pops to the previous folder before exiting to the Hub. Daemon setup & connection testing live solely in **Settings** (no separate Monitor screen).

## 3. Typography & Ergonomics Guardrails

- **Tabular Numerals (`TABULAR_NUMS`):** Mandatory on all countdown timers, INR paise currency totals, percentages, streaks, and badge counters.
- **Forms:** Every form uses `react-hook-form` + `zod` (`@hookform/resolvers/zod`) with inline validation errors.
- **Zero-Private-Data OS Surfaces:** Notifications and Live Surfaces (Dynamic Island / Live Alerts) never expose Vault secrets, encrypted Journal text, or INR amounts.
