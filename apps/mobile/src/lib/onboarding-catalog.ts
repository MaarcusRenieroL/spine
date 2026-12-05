export type OnboardingGoalId =
  | "deep_work"
  | "finance"
  | "habits_health"
  | "vault_security"
  | "remote_mac"
  | "knowledge_career";

export interface OnboardingGoal {
  id: OnboardingGoalId;
  title: string;
  subtitle: string;
  icon: string;
  recommendedModules: readonly string[];
}

export const ONBOARDING_GOALS: readonly OnboardingGoal[] = [
  {
    id: "deep_work",
    title: "Deep Work & Focus",
    subtitle: "Tasks, time-blocking, and distraction-free focus timers",
    icon: "timer-outline",
    recommendedModules: ["today", "tasks", "calendar", "focus"],
  },
  {
    id: "finance",
    title: "INR Finance & Budgets",
    subtitle: "Offline ledger, monthly limits, splits, and EMIs",
    icon: "wallet-outline",
    recommendedModules: ["today", "finance", "goals"],
  },
  {
    id: "habits_health",
    title: "Habits & Health",
    subtitle: "Daily streaks, workouts, hydration, and sleep logs",
    icon: "flame-outline",
    recommendedModules: ["today", "habits", "health"],
  },
  {
    id: "vault_security",
    title: "Zero-Knowledge Vault",
    subtitle: "Passwords, TOTP, autofill, and offline automations",
    icon: "lock-closed-outline",
    recommendedModules: ["today", "vault", "automations"],
  },
  {
    id: "remote_mac",
    title: "Remote Mac Control",
    subtitle: "Run coding agents, approve commands, and browse Mac files",
    icon: "terminal-outline",
    recommendedModules: ["today", "mac-pilot", "tasks"],
  },
  {
    id: "knowledge_career",
    title: "Knowledge & Career",
    subtitle: "Notes, journal, job pipeline, CRM, and weekly reviews",
    icon: "book-outline",
    recommendedModules: ["today", "knowledge", "jobs", "email", "contacts", "reviews"],
  },
] as const;

export function getRecommendedModulesForGoals(goalIds: readonly string[]): string[] {
  const result = new Set<string>(["today"]);
  for (const goalId of goalIds) {
    const goal = ONBOARDING_GOALS.find((g) => g.id === goalId);
    if (!goal) continue;
    for (const modId of goal.recommendedModules) {
      result.add(modId);
    }
  }
  return Array.from(result);
}

export type ModuleGuideKind = "wizard" | "coachmark";

export type WizardWidgetKey =
  | "mac_daemon_url"
  | "mac_default_agent"
  | "focus_duration"
  | "automations_notifications"
  | "vault_screen_capture";

export interface ModuleOnboardingStep {
  id: string;
  title: string;
  description: string;
  tip: string;
  icon: string;
  widgetKey?: WizardWidgetKey;
}

export interface ModuleOnboardingGuide {
  moduleId: string;
  moduleName: string;
  kind: ModuleGuideKind;
  badgeLabel: string;
  steps: readonly [ModuleOnboardingStep, ModuleOnboardingStep, ModuleOnboardingStep];
}

export const MODULE_ONBOARDING_GUIDES: Readonly<Record<string, ModuleOnboardingGuide>> = {
  vault: {
    moduleId: "vault",
    moduleName: "Vault",
    kind: "wizard",
    badgeLabel: "Setup Wizard",
    steps: [
      {
        id: "vault-1",
        title: "Zero-Knowledge Master Key",
        description:
          "Vault items are encrypted on-device with Argon2id and AES-256-GCM. Only your master password and recovery key can unlock them.",
        tip: "Keep your 24-word recovery kit stored safely offline.",
        icon: "key-outline",
      },
      {
        id: "vault-2",
        title: "Screen Capture & Session Lock",
        description:
          "Block screenshots and auto-lock your Vault when Spine goes to the background.",
        tip: "Toggle screen-capture protection directly below.",
        icon: "shield-checkmark-outline",
        widgetKey: "vault_screen_capture",
      },
      {
        id: "vault-3",
        title: "Autofill, TOTP & Expiry Alerts",
        description:
          "Add logins, cards, or identities, paste TOTP secrets in one tap, and enable Android Autofill inside Vault Security.",
        tip: "Logins require at least a username or email.",
        icon: "finger-print-outline",
      },
    ],
  },
  "mac-pilot": {
    moduleId: "mac-pilot",
    moduleName: "Remote Mac",
    kind: "wizard",
    badgeLabel: "Setup Wizard",
    steps: [
      {
        id: "mac-1",
        title: "Pair Your Mac Daemon",
        description:
          "Enter your Mac Daemon URL (LAN or Tailscale) and verify the connection before running remote tasks.",
        tip: "Example: http://100.x.y.z:4141",
        icon: "laptop-outline",
        widgetKey: "mac_daemon_url",
      },
      {
        id: "mac-2",
        title: "Choose Default Coding Agent",
        description: "Pick which agent runs when you start a new Remote Mac thread.",
        tip: "You can switch agents per thread anytime.",
        icon: "terminal-outline",
        widgetKey: "mac_default_agent",
      },
      {
        id: "mac-3",
        title: "Approve Commands & Browse Files",
        description:
          "Dangerous shell commands pause for your approval on-phone. Switch to the Files tab to preview or share files from your Mac.",
        tip: "Live agent output streams directly into the thread.",
        icon: "checkmark-done-outline",
      },
    ],
  },
  finance: {
    moduleId: "finance",
    moduleName: "Finance (INR)",
    kind: "wizard",
    badgeLabel: "Setup Wizard",
    steps: [
      {
        id: "fin-1",
        title: "Offline-First INR Ledger",
        description:
          "All Rupee amounts are stored as exact integer paise in local SQLite—no rounding drift and 100% offline.",
        tip: "Use the single + Transaction button to log Expense, Income, or Transfer.",
        icon: "wallet-outline",
      },
      {
        id: "fin-2",
        title: "Budgets, Accounts & Splits",
        description:
          "Track bank accounts, cards, and monthly category limits, or split a single receipt across multiple categories.",
        tip: "Multi-category splits keep each category budget accurate.",
        icon: "pie-chart-outline",
      },
      {
        id: "fin-3",
        title: "EMIs, CSV & Gmail Import",
        description: "Monitor recurring EMIs and export or import transaction statements anytime.",
        tip: "Pair Gmail receipt sync on your self-hosted server when ready.",
        icon: "receipt-outline",
      },
    ],
  },
  calendar: {
    moduleId: "calendar",
    moduleName: "Calendar",
    kind: "wizard",
    badgeLabel: "Setup Wizard",
    steps: [
      {
        id: "cal-1",
        title: "Time-Blocking & Day Views",
        description: "Plan your day with focused time blocks alongside tasks due today.",
        tip: "Tap the month header to expand or collapse the month picker.",
        icon: "calendar-outline",
      },
      {
        id: "cal-2",
        title: "Day Routine Templates",
        description:
          "Save repeatable morning, deep-work, or evening schedules as templates and apply them in one tap.",
        tip: "Scroll the templates sheet to pick or edit routines.",
        icon: "repeat-outline",
      },
      {
        id: "cal-3",
        title: "Google Calendar & ICS Sync",
        description:
          "Import .ics files offline or connect Google Calendar from your server settings.",
        tip: "Local edits queue automatically and sync when online.",
        icon: "sync-outline",
      },
    ],
  },
  focus: {
    moduleId: "focus",
    moduleName: "Focus & App Blocker",
    kind: "wizard",
    badgeLabel: "Setup Wizard",
    steps: [
      {
        id: "foc-1",
        title: "Set Your Default Focus Block",
        description:
          "Choose your default deep-work duration. Starting a session shows a live timer pill on your device.",
        tip: "25m is great for momentum; 50m or 90m suits deep coding.",
        icon: "timer-outline",
        widgetKey: "focus_duration",
      },
      {
        id: "foc-2",
        title: "Always-On Safety Whitelist",
        description:
          "Enforced focus blocking always keeps Dialer, UPI/Banking, Maps, Camera, and Emergency SOS accessible.",
        tip: "You can never accidentally lock yourself out of essentials.",
        icon: "shield-outline",
      },
      {
        id: "foc-3",
        title: "Bind Tasks & Distraction Limits",
        description:
          "Link a task or habit to each focus session and configure Android app blocking rules right below.",
        tip: "Completed sessions feed directly into your Reviews scorecard.",
        icon: "flash-outline",
      },
    ],
  },
  automations: {
    moduleId: "automations",
    moduleName: "Automations & Alerts",
    kind: "wizard",
    badgeLabel: "Setup Wizard",
    steps: [
      {
        id: "auto-1",
        title: "Offline Deterministic Rules",
        description:
          "Automations run locally on your device without needing an active internet connection or cloud LLM.",
        tip: "Ideal for hydration nudges, EOD check-ins, and budget warnings.",
        icon: "git-branch-outline",
      },
      {
        id: "auto-2",
        title: "Blocking Action Gates",
        description:
          "Escalate critical reminders into full-screen action gates until you log a check-in or resolve them.",
        tip: "Safety-critical apps always remain whitelisted.",
        icon: "notifications-circle-outline",
      },
      {
        id: "auto-3",
        title: "Enable Notification Delivery",
        description:
          "Grant notification permissions so scheduled alerts and reminders fire on time.",
        tip: "Tap below to verify or request OS notification permission.",
        icon: "notifications-outline",
        widgetKey: "automations_notifications",
      },
    ],
  },
  today: {
    moduleId: "today",
    moduleName: "Today & Inbox",
    kind: "coachmark",
    badgeLabel: "Quick Guide",
    steps: [
      {
        id: "today-1",
        title: "Your Daily Command Center",
        description:
          "See today's due tasks, habit momentum, focus timer, and quick capture in one calm feed.",
        tip: "Use the top-left Spine switcher to jump to any module.",
        icon: "sunny-outline",
      },
      {
        id: "today-2",
        title: "Natural-Language Quick Capture",
        description:
          "Type tasks, expenses, or notes into Quick Capture—Spine parses dates, INR amounts, and tags offline.",
        tip: "Tap ? in the header anytime to replay any guide.",
        icon: "sparkles-outline",
      },
      {
        id: "today-3",
        title: "One-Tap Deep Focus",
        description:
          "Launch a 25-minute focus sprint straight from Today and watch the live surface timer.",
        tip: "Everything writes to local SQLite first and syncs in the background.",
        icon: "play-circle-outline",
      },
    ],
  },
  tasks: {
    moduleId: "tasks",
    moduleName: "Tasks & Projects",
    kind: "coachmark",
    badgeLabel: "Quick Guide",
    steps: [
      {
        id: "tasks-1",
        title: "Today, Upcoming, Projects & Done",
        description:
          "Switch views from the top bar, filter by priority or project dropdown, and inspect completed tasks in Done.",
        tip: "Tap any task to edit status, subtasks, or markdown notes.",
        icon: "checkbox-outline",
      },
      {
        id: "tasks-2",
        title: "Long-Press for Bulk Actions",
        description:
          "Long-press any task row to select multiple items and complete, reschedule, or delete them together.",
        tip: "No cluttered select buttons—just long-press when needed.",
        icon: "layers-outline",
      },
      {
        id: "tasks-3",
        title: "Projects & Markdown Notes",
        description:
          "Group work into Projects with progress summaries and write rich descriptions with Write/Preview.",
        tip: "Use fullscreen mode in the markdown editor for long specs.",
        icon: "folder-outline",
      },
    ],
  },
  habits: {
    moduleId: "habits",
    moduleName: "Habits",
    kind: "coachmark",
    badgeLabel: "Quick Guide",
    steps: [
      {
        id: "hab-1",
        title: "Today's Momentum First",
        description:
          "Track daily progress from the top Momentum card and tap any day in the Mon–Sun week strip.",
        tip: "Swipe or tap check-ins for instant streak updates.",
        icon: "flame-outline",
      },
      {
        id: "hab-2",
        title: "Heatmaps & Quit Tracking",
        description:
          "Open any habit to inspect streak heatmaps, filter date ranges via dropdown, or track days clean.",
        tip: "Choose from 50 searchable icons when creating habits.",
        icon: "grid-outline",
      },
      {
        id: "hab-3",
        title: "Routines & Reminders",
        description:
          "Attach reminder times so Spine nudges you automatically without cluttering your calendar.",
        tip: "Habit completions also count toward your End-of-Day review.",
        icon: "alarm-outline",
      },
    ],
  },
  goals: {
    moduleId: "goals",
    moduleName: "Goals & Milestones",
    kind: "coachmark",
    badgeLabel: "Quick Guide",
    steps: [
      {
        id: "goal-1",
        title: "Quarterly Targets & Anti-Goals",
        description:
          "Define clear outcomes alongside Anti-Goals so you know what to protect your time from.",
        tip: "Use the status dropdown inside any goal to update progress.",
        icon: "flag-outline",
      },
      {
        id: "goal-2",
        title: "Milestones & Progress Rollup",
        description: "Break big goals into ordered milestones and check them off as you ship.",
        tip: "Completion percentage updates automatically.",
        icon: "ribbon-outline",
      },
      {
        id: "goal-3",
        title: "Review Cadence",
        description:
          "Revisit active goals during your weekly and monthly Reviews to keep priorities sharp.",
        tip: "Archive completed goals anytime to keep the list focused.",
        icon: "trending-up-outline",
      },
    ],
  },
  knowledge: {
    moduleId: "knowledge",
    moduleName: "Knowledge & Journal",
    kind: "coachmark",
    badgeLabel: "Quick Guide",
    steps: [
      {
        id: "know-1",
        title: "Offline Markdown & Wiki-Links",
        description: "Create notes with [[wiki-links]], tags, and full-text SQLite FTS search.",
        tip: "Export or import plain Markdown anytime.",
        icon: "book-outline",
      },
      {
        id: "know-2",
        title: "Zero-Knowledge Encrypted Journal",
        description:
          "Lock personal journal entries with your Vault key so server sync only sees opaque ciphertext.",
        tip: "Unlock Vault once per session to read encrypted entries.",
        icon: "journal-outline",
      },
      {
        id: "know-3",
        title: "Bookmarks & Inbox Triage",
        description:
          "Save links from Android's share sheet and triage them into permanent notes later.",
        tip: "Everything works offline with instant search.",
        icon: "bookmark-outline",
      },
    ],
  },
  health: {
    moduleId: "health",
    moduleName: "Health & Fitness",
    kind: "coachmark",
    badgeLabel: "Quick Guide",
    steps: [
      {
        id: "hea-1",
        title: "Hydration, Sleep & Nutrition",
        description:
          "Log +250 ml water, meals, and sleep hours in seconds from Today, Health, or Android Quick Tiles.",
        tip: "Widgets let you log water without opening the full app.",
        icon: "water-outline",
      },
      {
        id: "hea-2",
        title: "Workouts & Sets",
        description: "Record workout templates, exercises, reps, and weights offline.",
        tip: "Open any workout to review volume and personal bests.",
        icon: "barbell-outline",
      },
      {
        id: "hea-3",
        title: "Daily Readiness Trends",
        description: "Spot patterns between sleep, workouts, and deep-work focus inside Reviews.",
        tip: "All health logs stay private on your device and self-hosted server.",
        icon: "fitness-outline",
      },
    ],
  },
  jobs: {
    moduleId: "jobs",
    moduleName: "Job Tracker",
    kind: "coachmark",
    badgeLabel: "Quick Guide",
    steps: [
      {
        id: "job-1",
        title: "Application Pipeline",
        description: "Track roles across Saved, Applied, Interviewing, Offer, and Archived stages.",
        tip: "Keep salary range, role link, and next action in one place.",
        icon: "briefcase-outline",
      },
      {
        id: "job-2",
        title: "Interview Notes & Prep",
        description: "Attach round-by-round notes and follow-up dates to every application.",
        tip: "Link contacts from Personal CRM for referrals.",
        icon: "document-text-outline",
      },
      {
        id: "job-3",
        title: "Follow-Up Discipline",
        description: "Pair applications with Email Follow-Ups so no recruiter thread goes cold.",
        tip: "Filter by stage to focus on active interviews.",
        icon: "checkmark-circle-outline",
      },
    ],
  },
  email: {
    moduleId: "email",
    moduleName: "Email Follow-Ups",
    kind: "coachmark",
    badgeLabel: "Quick Guide",
    steps: [
      {
        id: "eml-1",
        title: "Track Pending Replies",
        description:
          "Log important outreach threads with a due date so Spine reminds you when to nudge.",
        tip: "Great for applications, clients, and approvals.",
        icon: "mail-outline",
      },
      {
        id: "eml-2",
        title: "Waiting vs. Done",
        description:
          "Keep your active follow-up queue short and mark threads resolved as soon as they reply.",
        tip: "Add quick context notes so you remember the ask.",
        icon: "time-outline",
      },
      {
        id: "eml-3",
        title: "Zero Inbox Clutter",
        description: "Track only the threads that need action without connecting your full inbox.",
        tip: "Works 100% offline.",
        icon: "paper-plane-outline",
      },
    ],
  },
  contacts: {
    moduleId: "contacts",
    moduleName: "Personal CRM",
    kind: "coachmark",
    badgeLabel: "Quick Guide",
    steps: [
      {
        id: "con-1",
        title: "People Directory",
        description:
          "Keep key contacts, roles, birthdays, and relationship cadence in one private directory.",
        tip: "Search by name, company, or tag.",
        icon: "people-outline",
      },
      {
        id: "con-2",
        title: "Interaction Logs",
        description:
          "Jot down quick notes after calls or coffees so you remember context months later.",
        tip: "Long-press rows for bulk actions.",
        icon: "chatbubbles-outline",
      },
      {
        id: "con-3",
        title: "Stay-in-Touch Cadence",
        description: "Set a reconnect interval for close friends and mentors to avoid drifting.",
        tip: "Private to your device and self-hosted server.",
        icon: "heart-outline",
      },
    ],
  },
  reviews: {
    moduleId: "reviews",
    moduleName: "Reviews & Analytics",
    kind: "coachmark",
    badgeLabel: "Quick Guide",
    steps: [
      {
        id: "rev-1",
        title: "Weekly, Monthly & Yearly Scorecards",
        description:
          "Review tasks completed, focus minutes, habit consistency, and spending trends side by side.",
        tip: "All metrics compute deterministically from local SQLite.",
        icon: "bar-chart-outline",
      },
      {
        id: "rev-2",
        title: "End-of-Day Reflection",
        description: "Close each day with wins, blockers, and tomorrow's top priority.",
        tip: "Takes under 2 minutes.",
        icon: "moon-outline",
      },
      {
        id: "rev-3",
        title: "Adjust Next Week's Load",
        description: "Use scorecard trends to trim over-commitments and protect deep-work blocks.",
        tip: "Pair with Goals to keep quarterly targets on track.",
        icon: "analytics-outline",
      },
    ],
  },
  inbox: {
    moduleId: "inbox",
    moduleName: "Inbox",
    kind: "coachmark",
    badgeLabel: "Quick Guide",
    steps: [
      {
        id: "inb-1",
        title: "Unified Capture Queue",
        description:
          "Everything shared from Android or captured quickly lands here until you triage it.",
        tip: "Keep Inbox near zero once a day.",
        icon: "tray-outline",
      },
      {
        id: "inb-2",
        title: "Convert in One Tap",
        description: "Turn any inbox item into a Task, Note, Expense, or Archive it cleanly.",
        tip: "Works offline and syncs queued captures automatically.",
        icon: "swap-horizontal-outline",
      },
      {
        id: "inb-3",
        title: "Android Share Sheet Ready",
        description: "Share links, text, or images from any Android app straight to Spine.",
        tip: "Spine processes shared items on next foreground.",
        icon: "share-outline",
      },
    ],
  },
};

export const WIZARD_MODULE_IDS = Object.values(MODULE_ONBOARDING_GUIDES)
  .filter((g) => g.kind === "wizard")
  .map((g) => g.moduleId);

export const COACHMARK_MODULE_IDS = Object.values(MODULE_ONBOARDING_GUIDES)
  .filter((g) => g.kind === "coachmark")
  .map((g) => g.moduleId);

export function resolveModuleIdFromPathname(pathname: string): string | null {
  const normalized =
    pathname.length > 1 && pathname.endsWith("/") ? pathname.slice(0, -1) : pathname;

  if (normalized === "/") return "today";
  if (normalized === "/inbox") return "inbox";
  if (normalized === "/vault") return "vault";
  if (normalized === "/automations") return "automations";

  if (normalized.startsWith("/modules/")) {
    const rest = normalized.slice("/modules/".length);
    if (!rest || rest.includes("/")) return null;
    return rest in MODULE_ONBOARDING_GUIDES ? rest : null;
  }

  return null;
}
