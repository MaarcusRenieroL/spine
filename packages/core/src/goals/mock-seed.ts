import { addDays, toDateString } from "../habits/date-utils.js";
import type { LocalDatabase } from "../sqlite/local-store.js";
import { GoalService } from "./goal-service.js";

export async function seedMockGoalsData(
  db: LocalDatabase,
  options: { nowMs?: number } = {},
): Promise<{ createdCount: number }> {
  const nowMs = options.nowMs ?? Date.now();
  const today = toDateString(nowMs);
  const start = addDays(today, -14);
  const qTarget = addDays(today, 45);
  const yrTarget = addDays(today, 90);

  const service = new GoalService(db);
  const existing = await service.listGoals();
  if (existing.length > 0) {
    return { createdCount: 0 };
  }

  await service.createGoal(
    {
      title: "Ship Spine v0.5 Personal OS Core",
      why_md: "Replace fragmented productivity apps with one **offline-first** daily driver.",
      anti_goals: [
        "No feature bloat before core workflows feel fast",
        "Never compromise local-first SQLite reliability",
      ],
      mode: "MILESTONE",
      category: "Engineering",
      start_date: start,
      target_date: qTarget,
      milestones: [
        { title: "Tasks & Projects Kanban", completed: true, completed_at_ms: nowMs },
        { title: "Offline Calendar & Time-Blocking", completed: true, completed_at_ms: nowMs },
        { title: "Goals & Milestones Tracker", completed: false },
        { title: "7-day daily dogfooding streak", completed: false },
      ],
    },
    { nowMs },
  );

  await service.createGoal(
    {
      title: "Build ₹1,50,000 Emergency Runway",
      why_md: "6 months of calm, zero-stress runway in liquid savings.",
      anti_goals: ["Do not dip into runway for impulse gadgets"],
      mode: "NUMERIC",
      category: "Finance",
      start_date: start,
      target_date: yrTarget,
      current_value: 6_500_000, // ₹65,000 in paise
      target_value: 15_000_000, // ₹1,50,000 in paise
      unit: "INR",
      is_currency_paise: true,
      auto_source: "NONE",
    },
    { nowMs },
  );

  await service.createGoal(
    {
      title: "50 Morning Deep-Work Sessions",
      why_md: "Consistent morning focus compounds faster than weekend marathons.",
      anti_goals: ["No social feeds before the first focus block"],
      mode: "HABIT_LINKED",
      category: "Discipline",
      start_date: start,
      target_date: yrTarget,
      current_value: 12,
      target_value: 50,
      unit: "sessions",
      auto_source: "NONE",
    },
    { nowMs },
  );

  return { createdCount: 3 };
}
