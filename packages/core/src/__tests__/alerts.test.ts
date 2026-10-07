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

    // After snooze expires, reads report it as active without writing...
    const reactivated = await alerts.getActiveBlockingAlert(10_000 + 11 * 60_000);
    expect(reactivated?.id).toBe(a1.id);
    expect(reactivated?.status).toBe("ACTIVE");
    expect((await alerts.listAlerts({ statuses: ["SNOOZED"] }))[0]?.id).toBe(a1.id);

    // ...until an explicit reactivation pass persists the new status.
    expect(await alerts.reactivateExpiredSnoozes(10_000 + 11 * 60_000)).toBe(1);
    expect((await alerts.listAlerts({ statuses: ["ACTIVE"] }))[0]?.id).toBe(a1.id);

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

  it("only completes a hard block once the linked entity is actually finished", async () => {
    const exec = new NodeSqliteExecutor(":memory:");
    await initLocalDatabase(exec);
    const db = new LocalDatabase(exec);
    const alerts = new BlockingAlertService(db);

    const inbox = await db.upsertEntity("universal_inbox_item", {
      content_type: "TEXT",
      raw_text: "Pay the electricity bill",
      status: "PENDING",
    });
    const alert = await alerts.createAlert({
      title: "Pay Electricity Bill",
      message: "This cannot be dismissed until the inbox item is triaged",
      required_action_type: "triage_inbox_item",
      required_entity_type: "universal_inbox_item",
      required_entity_id: inbox.id,
      nowMs: 10_000,
    });

    await expect(alerts.complete(alert.id, 20_000)).rejects.toThrow("not finished");

    await db.upsertEntity(
      "universal_inbox_item",
      { content_type: "TEXT", raw_text: "Pay the electricity bill", status: "TRIAGED" },
      { id: inbox.id },
    );

    const completed = await alerts.complete(alert.id, 30_000);
    expect(completed.status).toBe("COMPLETED");
    expect(completed.resolved_at_ms).toBe(30_000);

    exec.close();
  });
});
