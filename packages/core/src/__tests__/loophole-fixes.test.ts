import {
  BlockerService,
  BlockingAlertService,
  EMERGENCY_OVERRIDE_PHRASE,
  FocusService,
  HabitService,
  LocalDatabase,
  computeFocusElapsedSec,
  evaluateHabitsAlerts,
  getFocusSessionPayload,
  initLocalDatabase,
  isSafetyWhitelisted,
  parseBankPdfStatementText,
  toDateString,
} from "@spine/core";
import { NodeSqliteExecutor } from "@spine/core/testing";
import { describe, expect, it } from "vitest";

async function setupTestDb() {
  const executor = new NodeSqliteExecutor(":memory:");
  await initLocalDatabase(executor);
  return new LocalDatabase(executor);
}

describe("Core loophole fixes & PDF parser", () => {
  it("computes wall-clock focus elapsed seconds across pause/resume without drift", async () => {
    const db = await setupTestDb();
    const focus = new FocusService(db);

    const t0 = 1_700_000_000_000;
    const session = await focus.startSession({
      mode: "POMODORO",
      label: "Deep Work",
      planned_duration_sec: 1500,
      nowMs: t0,
    });

    // 120s elapsed in background
    expect(computeFocusElapsedSec(getFocusSessionPayload(session), t0 + 120_000)).toBe(120);

    // Pause at t0 + 120s
    const paused = await focus.pauseSession(session.id, 0, t0 + 120_000);
    expect(paused).not.toBeNull();
    expect(computeFocusElapsedSec(getFocusSessionPayload(paused!), t0 + 500_000)).toBe(120);

    // Resume at t0 + 500s and check at t0 + 560s -> 120 + 60 = 180s
    const resumed = await focus.resumeSession(session.id, t0 + 500_000);
    expect(resumed).not.toBeNull();
    expect(computeFocusElapsedSec(getFocusSessionPayload(resumed!), t0 + 560_000)).toBe(180);
  });

  it("enforces unstarted habit completion before clearing a habit Blocking Alert", async () => {
    const db = await setupTestDb();
    const habits = new HabitService(db);
    const alerts = new BlockingAlertService(db);

    const habit = await habits.createHabit({
      title: "Morning Run",
      habit_type: "BUILD",
      frequency_type: "DAILY",
      blocking_alert_enabled: true,
      cutoff_time_hhmm: "07:00",
    });

    const alert = await alerts.createAlert({
      title: "Habit Cutoff: Morning Run",
      message: "Complete your habit",
      severity: "HARD_BLOCK",
      required_action_type: "complete_habit",
      required_entity_type: "habit",
      required_entity_id: habit.id,
    });

    await expect(alerts.complete(alert.id)).rejects.toThrow(
      /Complete this habit for today before dismissing/i,
    );

    await habits.toggleBinaryCheckin(habit.id, toDateString());
    const completed = await alerts.complete(alert.id);
    expect(completed.status).toBe("COMPLETED");
  });

  it("enforces anti-tamper lock on upsertRule, positive spendGraceMinutes, and expanded Safety Whitelist", async () => {
    const db = await setupTestDb();
    const blocker = new BlockerService(db);
    const now = 1_700_000_000_000;

    const rule = await blocker.upsertRule(
      {
        rule_type: "NSFW_FILTER",
        name: "Adult Filter",
        is_enabled: true,
      },
      now,
    );
    await blocker.enableAntiTamperLock(rule.id, 24, now);

    await expect(
      blocker.upsertRule(
        {
          id: rule.id,
          rule_type: "NSFW_FILTER",
          name: "Adult Filter",
          is_enabled: false,
          anti_tamper_lock_until_ms: null,
        },
        now + 60_000,
      ),
    ).rejects.toThrow(/Anti-Tamper Lock is active/i);

    const allowlist = await blocker.upsertRule({
      rule_type: "ALLOWLIST_CONFIG",
      name: "Allowlist",
      weekly_grace_mins: 60,
    });
    await expect(blocker.spendGraceMinutes(allowlist.id, -15)).rejects.toThrow(/positive number/i);

    expect(isSafetyWhitelisted("com.google.android.dialer")).toBe(true);
    expect(isSafetyWhitelisted("com.phonepe.app")).toBe(true);
    expect(isSafetyWhitelisted("com.instagram.android")).toBe(false);
  });

  it("parses Indian bank PDF statement text into deduplicated transactions", () => {
    const pdfText = `
      HDFC BANK STATEMENT
      06/12/2026 UPI-SWIGGY-ORDER 450.00 Dr 12,500.00 Cr
      05-12-2026 SALARY CREDIT ACME CORP 85,000.00 Cr 97,500.00 Cr
      04 Dec 2026 AMAZON PAY INDIA 1,299.50
    `;
    const txs = parseBankPdfStatementText(pdfText);
    expect(txs).toHaveLength(3);
    expect(txs[0]!.entry_type).toBe("EXPENSE");
    expect(txs[0]!.amount_paise).toBe(45000);
    expect(txs[1]!.entry_type).toBe("INCOME");
    expect(txs[1]!.amount_paise).toBe(8500000);
    expect(txs[2]!.entry_type).toBe("EXPENSE");
    expect(txs[2]!.amount_paise).toBe(129950);
    expect(new Set(txs.map((t) => t.deduplication_hash)).size).toBe(3);
  });

  it("does not recreate an overridden habit cutoff alert on the same day", async () => {
    const db = await setupTestDb();
    const habits = new HabitService(db);
    const alerts = new BlockingAlertService(db);

    await habits.createHabit({
      title: "Evening Shutdown",
      habit_type: "BUILD",
      frequency_type: "DAILY",
      blocking_alert_enabled: true,
      cutoff_time_hhmm: "00:01",
    });

    const nowMs = Date.now();
    const firstEval = await evaluateHabitsAlerts(db, { nowMs });
    expect(firstEval.createdAlertIds).toHaveLength(1);

    await alerts.emergencyOverride(firstEval.createdAlertIds[0]!, {
      confirmationPhrase: EMERGENCY_OVERRIDE_PHRASE,
      reason: "Testing override should not re-trigger",
      nowMs,
    });

    const secondEval = await evaluateHabitsAlerts(db, { nowMs: nowMs + 60_000 });
    expect(secondEval.createdAlertIds).toHaveLength(0);
  });
});
