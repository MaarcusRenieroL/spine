import {
  AutomationEngine,
  EntityLinkService,
  InboxService,
  LocalDatabase,
  evaluateCondition,
  initLocalDatabase,
} from "@spine/core";
import { NodeSqliteExecutor } from "@spine/core/testing";
import { describe, expect, it } from "vitest";

describe("AutomationEngine", () => {
  it("evaluates conditions across all operators and modes", () => {
    const payload = { amount: 1500, merchant: "HDFC Credit Card", urgent: true };

    expect(evaluateCondition({ mode: "all", clauses: [] }, payload)).toBe(true);
    expect(
      evaluateCondition(
        {
          mode: "all",
          clauses: [
            { field: "amount", op: "gte", value: 1000 },
            { field: "merchant", op: "contains", value: "hdfc" },
            { field: "urgent", op: "eq", value: true },
          ],
        },
        payload,
      ),
    ).toBe(true);
    expect(
      evaluateCondition(
        {
          mode: "any",
          clauses: [
            { field: "amount", op: "lt", value: 100 },
            { field: "merchant", op: "exists" },
          ],
        },
        payload,
      ),
    ).toBe(true);
    expect(
      evaluateCondition(
        {
          mode: "all",
          clauses: [{ field: "amount", op: "lt", value: 100 }],
        },
        payload,
      ),
    ).toBe(false);
  });

  it("dispatches offline rules on InboxService hooks, logs runs, and supports multi-facet filtering", async () => {
    const exec = new NodeSqliteExecutor(":memory:");
    await initLocalDatabase(exec);
    const db = new LocalDatabase(exec);
    const engine = new AutomationEngine(db);
    const links = new EntityLinkService(db);
    const inbox = new InboxService(db, { automations: engine, links });

    const rule1 = await engine.createRule({
      name: "Follow up on urgent inbox",
      trigger_event: "inbox.item_captured",
      condition: {
        mode: "all",
        clauses: [{ field: "raw_text", op: "contains", value: "urgent" }],
      },
      action: { type: "capture_inbox", raw_text: "Review urgent follow-up" },
      nowMs: 1000,
    });

    const rule2 = await engine.createRule({
      name: "Paused rule",
      trigger_event: "inbox.item_captured",
      is_enabled: false,
      action: { type: "log_event", message: "Should not run" },
      nowMs: 2000,
    });

    // Capture non-matching -> SKIPPED
    await inbox.capture({ raw_text: "Buy groceries", nowMs: 3000 });
    let runs = await engine.listRuns(rule1.id);
    expect(runs[0]?.status).toBe("SKIPPED");

    // Capture matching -> SUCCESS and creates follow-up inbox item
    const urgentItem = await inbox.capture({
      raw_text: "Urgent: pay electricity bill",
      nowMs: 4000,
    });
    runs = await engine.listRuns(rule1.id);
    expect(runs[0]?.status).toBe("SUCCESS");

    const allInbox = await inbox.list({ status: "PENDING" });
    expect(allInbox.some((i) => i.raw_text === "Review urgent follow-up")).toBe(true);

    // Triaging creates an automatic entity_link
    await inbox.triage(urgentItem.id, { targetType: "task", targetId: "task_99", nowMs: 5000 });
    const itemLinks = await links.getLinksForEntity("universal_inbox_item", urgentItem.id);
    expect(itemLinks.outgoing).toHaveLength(1);
    expect(itemLinks.outgoing[0]?.relation_label).toBe("triaged_from");

    // Multi-facet listRules + sorting
    const enabledOnly = await engine.listRules({
      enabled: true,
      triggers: ["inbox.item_captured"],
    });
    expect(enabledOnly.map((r) => r.id)).toEqual([rule1.id]);

    const allAsc = await engine.listRules({ sortBy: "created_at_ms", sortDir: "asc" });
    expect(allAsc.map((r) => r.id)).toEqual([rule1.id, rule2.id]);

    // Loop-depth guard
    expect(await engine.dispatchEvent("inbox.item_captured", {}, { depth: 3 })).toEqual([]);

    exec.close();
  });
});
