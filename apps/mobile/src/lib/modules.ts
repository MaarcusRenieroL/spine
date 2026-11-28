import type { Ionicons } from "@expo/vector-icons";
import type { ComponentProps } from "react";

export type IoniconName = ComponentProps<typeof Ionicons>["name"];

export type ModuleGroupName =
  | "Daily Core"
  | "Productivity"
  | "Discipline"
  | "Knowledge & Life"
  | "Security & Career";

export interface ModuleCatalogEntry {
  id: string;
  name: string;
  shortName: string;
  description: string;
  group: ModuleGroupName;
  icon: IoniconName;
  route: string;
  implemented: boolean;
  roadmapSlice: string;
}

export const MODULE_LIST: readonly ModuleCatalogEntry[] = [
  {
    id: "today",
    name: "Today & Inbox",
    shortName: "Today",
    description: "Daily command center & quick capture",
    group: "Daily Core",
    icon: "sunny-outline",
    route: "/",
    implemented: true,
    roadmapSlice: "SPINE-0.1.4",
  },
  {
    id: "automations",
    name: "Automations & Alerts",
    shortName: "Automations",
    description: "Offline rules & blocking action gates",
    group: "Daily Core",
    icon: "flash-outline",
    route: "/automations",
    implemented: true,
    roadmapSlice: "SPINE-0.1.6",
  },
  {
    id: "mac-pilot",
    name: "Remote Mac",
    shortName: "Remote",
    description: "Remote Mac agents, files & health",
    group: "Daily Core",
    icon: "terminal-outline",
    route: "/modules/mac-pilot",
    implemented: true,
    roadmapSlice: "SPINE-0.9.x",
  },
  {
    id: "vault",
    name: "Vault",
    shortName: "Vault",
    description: "Passwords, TOTP, passkeys & documents",
    group: "Security & Career",
    icon: "lock-closed-outline",
    route: "/vault",
    implemented: true,
    roadmapSlice: "SPINE-0.2.x",
  },
  {
    id: "tasks",
    name: "Tasks & Projects",
    shortName: "Tasks",
    description: "Checklists, Kanban, and dependencies",
    group: "Productivity",
    icon: "checkbox-outline",
    route: "/modules/tasks",
    implemented: true,
    roadmapSlice: "SPINE-0.5.x",
  },
  {
    id: "calendar",
    name: "Calendar",
    shortName: "Calendar",
    description: "Standalone time-blocking & events",
    group: "Productivity",
    icon: "calendar-outline",
    route: "/modules/calendar",
    implemented: true,
    roadmapSlice: "SPINE-0.5.x",
  },
  {
    id: "goals",
    name: "Goals & Milestones",
    shortName: "Goals",
    description: "Quarterly targets & cross-module progress",
    group: "Productivity",
    icon: "flag-outline",
    route: "/modules/goals",
    implemented: true,
    roadmapSlice: "SPINE-0.5.x",
  },
  {
    id: "habits",
    name: "Habits",
    shortName: "Habits",
    description: "Routines, streaks, heatmaps & quit tracking",
    group: "Discipline",
    icon: "flame-outline",
    route: "/modules/habits",
    implemented: true,
    roadmapSlice: "SPINE-0.4.x",
  },
  {
    id: "focus",
    name: "Focus & App Blocker",
    shortName: "Focus",
    description: "Deep-work timer, allowlist & limits",
    group: "Discipline",
    icon: "timer-outline",
    route: "/modules/focus",
    implemented: true,
    roadmapSlice: "SPINE-0.4.x",
  },
  {
    id: "knowledge",
    name: "Knowledge Base & Journal",
    shortName: "Knowledge",
    description: "Notes, wiki-links, bookmarks & daily log",
    group: "Knowledge & Life",
    icon: "book-outline",
    route: "/modules/knowledge",
    implemented: false,
    roadmapSlice: "SPINE-0.6.x",
  },
  {
    id: "health",
    name: "Health & Fitness",
    shortName: "Health",
    description: "Workouts, nutrition, hydration & sleep",
    group: "Knowledge & Life",
    icon: "fitness-outline",
    route: "/modules/health",
    implemented: false,
    roadmapSlice: "SPINE-0.7.x",
  },
  {
    id: "finance",
    name: "Finance (INR)",
    shortName: "Finance",
    description: "Double-entry ledger, budgets, cards & EMIs",
    group: "Knowledge & Life",
    icon: "wallet-outline",
    route: "/modules/finance",
    implemented: true,
    roadmapSlice: "SPINE-0.3.x",
  },
  {
    id: "jobs",
    name: "Job Tracker",
    shortName: "Jobs",
    description: "Application pipeline & interview notes",
    group: "Security & Career",
    icon: "briefcase-outline",
    route: "/modules/jobs",
    implemented: false,
    roadmapSlice: "SPINE-0.8.x",
  },
  {
    id: "email",
    name: "Email Follow-Ups",
    shortName: "Email",
    description: "Reply tracking & outreach reminders",
    group: "Security & Career",
    icon: "mail-outline",
    route: "/modules/email",
    implemented: false,
    roadmapSlice: "SPINE-0.8.x",
  },
  {
    id: "contacts",
    name: "Personal CRM",
    shortName: "Contacts",
    description: "People directory & interaction logs",
    group: "Security & Career",
    icon: "people-outline",
    route: "/modules/contacts",
    implemented: false,
    roadmapSlice: "SPINE-0.8.x",
  },
  {
    id: "reviews",
    name: "Reviews & Analytics",
    shortName: "Reviews",
    description: "Weekly, monthly & yearly scorecards",
    group: "Security & Career",
    icon: "bar-chart-outline",
    route: "/modules/reviews",
    implemented: false,
    roadmapSlice: "SPINE-0.8.x",
  },
] as const;

export const MODULE_CATALOG: Record<string, ModuleCatalogEntry> = Object.fromEntries(
  MODULE_LIST.map((mod) => [mod.id, mod]),
);

const GROUP_ORDER: readonly ModuleGroupName[] = [
  "Daily Core",
  "Productivity",
  "Discipline",
  "Knowledge & Life",
  "Security & Career",
];

export interface ModuleGroup {
  group: ModuleGroupName;
  items: readonly ModuleCatalogEntry[];
}

export const MODULE_GROUPS: readonly ModuleGroup[] = GROUP_ORDER.map((group) => ({
  group,
  items: MODULE_LIST.filter((mod) => mod.group === group),
}));

export function getModuleById(id: string): ModuleCatalogEntry | undefined {
  return MODULE_CATALOG[id];
}

export function getModuleRoute(id: string): string {
  return MODULE_CATALOG[id]?.route ?? `/modules/${id}`;
}
