import {
  AutomationEngine,
  BlockingAlertService,
  EMERGENCY_OVERRIDE_PHRASE,
  LocalDatabase,
  initLocalDatabase,
} from "@spine/core";
import { NodeSqliteExecutor } from "@spine/core/testing";
import { describe, expect, it } from "vitest";

describe("BlockingAlertService", () => {
  it("enforces snooze caps, auto-reactivates expired snoozes, completes, and validates emergency override", async () => {
    const exec = new NodeSqliteExecutor(":memory:");
    await initLocalDatabase(exec);
    const db = new LocalDatabase(exec);
    const alerts = new BlockingAlertService(db);

    const a1 = await alerts.createAlert({
      title: "Credit Card Due",
      message: "HDFC statement due tonight",
      severity: "HARD_BLOCK",
      required_action_type: "confirm_payment",
      max_snoozes: 1,
      nowMs: 10_000,
    });

    expect((await alerts.getActiveBlockingAlert(10_000))?.id).toBe(a1.id);

    // First snooze (10 mins)
    const snoozed = await alerts.snooze(a1.id, 10, 10_000);
    expect(snoozed.status).toBe("SNOOZED");
    expect(snoozed.snooze_count).toBe(1);
    expect(await alerts.getActiveBlockingAlert(10_000 + 5 * 60_000)).toBeNull();

    // After snooze expires, getActiveBlockingAlert auto-reactivates it
    const reactivated = await alerts.getActiveBlockingAlert(10_000 + 11 * 60_000);
    expect(reactivated?.id).toBe(a1.id);
    expect(reactivated?.status).toBe("ACTIVE");

    // Second snooze hits max_snoozes=1 cap
    await expect(alerts.snooze(a1.id, 10, 10_000 + 12 * 60_000)).rejects.toThrow(
      "Snooze limit reached",
    );

    // Emergency override rejects wrong phrase or short reason
    await expect(
      alerts.emergencyOverride(a1.id, {
        confirmationPhrase: "wrong",
        reason: "Need to check something urgent",
      }),
    ).rejects.toThrow();
    await expect(
      alerts.emergencyOverride(a1.id, {
        confirmationPhrase: EMERGENCY_OVERRIDE_PHRASE,
        reason: "short",
      }),
    ).rejects.toThrow();

    // Valid emergency override clears the gate
    const overridden = await alerts.emergencyOverride(a1.id, {
      confirmationPhrase: EMERGENCY_OVERRIDE_PHRASE,
      reason: "Traveling without banking OTP access right now",
      nowMs: 20_000,
    });
    expect(overridden.status).toBe("OVERRIDDEN");
    expect(await alerts.getActiveBlockingAlert(20_000)).toBeNull();

    // Complete flow & multi-facet listAlerts
    const a2 = await alerts.createAlert({
      title: "Nightly Journal",
      message: "Log today's reflection",
      severity: "SOFT_NUDGE",
      required_action_type: "journal_entry",
      nowMs: 30_000,
    });
    const completed = await alerts.complete(a2.id, 35_000);
    expect(completed.status).toBe("COMPLETED");

    const softOnly = await alerts.listAlerts({ severities: ["SOFT_NUDGE"], query: "Journal" });
    expect(softOnly).toHaveLength(1);
    expect(softOnly[0]?.id).toBe(a2.id);

    exec.close();
  });

  it("fires a HARD_BLOCK alert from an AutomationEngine rule", async () => {
    const exec = new NodeSqliteExecutor(":memory:");
    await initLocalDatabase(exec);
    const db = new LocalDatabase(exec);
    const engine = new AutomationEngine(db);
    const alerts = new BlockingAlertService(db);

    await engine.createRule({
      name: "Budget exceeded hard block",
      trigger_event: "budget.threshold_reached",
      condition: {
        mode: "all",
        clauses: [{ field: "pct", op: "gte", value: 100 }],
      },
      action: {
        type: "fire_blocking_alert",
        title: "Budget Limit Reached",
        message: "Dining budget reached 100%",
        severity: "HARD_BLOCK",
        required_action_type: "review_budget",
        max_snoozes: 1,
      },
      nowMs: 1000,
    });

    const runs = await engine.dispatchEvent(
      "budget.threshold_reached",
      { pct: 105, entity_type: "budget", entity_id: "b_1" },
      { nowMs: 2000 },
    );
    expect(runs[0]?.status).toBe("SUCCESS");

    const active = await alerts.getActiveBlockingAlert(2000);
    expect(active?.title).toBe("Budget Limit Reached");
    expect(active?.required_entity_id).toBe("b_1");

    exec.close();
  });
});
