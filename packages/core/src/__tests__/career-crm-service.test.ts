import {
  CareerCrmService,
  LocalDatabase,
  computeJobFunnel,
  getContactPayload,
  getJobAppPayload,
  getReviewSnapshotPayload,
  initLocalDatabase,
  isFollowUpDue,
  isKeepInTouchDue,
} from "@spine/core";
import { NodeSqliteExecutor } from "@spine/core/testing";
import { afterEach, beforeEach, describe, expect, it } from "vitest";

describe("CareerCrmService", () => {
  let executor: NodeSqliteExecutor;
  let db: LocalDatabase;
  let crm: CareerCrmService;

  beforeEach(async () => {
    executor = new NodeSqliteExecutor(":memory:");
    await initLocalDatabase(executor);
    db = new LocalDatabase(executor);
    crm = new CareerCrmService(db);
  });

  afterEach(async () => {
    await executor.close();
  });

  it("tracks job pipeline, interview rounds, and funnel metrics", async () => {
    const j1 = await crm.createJobApp({
      company: "Linear",
      role: "Product Engineer",
      stage: "APPLIED",
      applied_date: "2026-12-01",
    });
    await crm.addInterviewRound(j1.id, {
      round_name: "Technical Screen",
      round_date: "2026-12-05",
      notes: "Clean architecture chat",
      outcome: "PASSED",
    });
    const updated = await db.getEntity("job_app", j1.id);
    expect(getJobAppPayload(updated!).stage).toBe("INTERVIEW");
    expect(getJobAppPayload(updated!).interview_rounds).toHaveLength(1);

    const funnel = computeJobFunnel(await crm.listJobApps());
    expect(funnel.interviewRatePct).toBe(100);
  });

  it("evaluates email follow-up nudges and updates contact last_contacted_date", async () => {
    expect(
      isFollowUpDue(
        {
          recipient_name: "Alex",
          recipient_email: "",
          subject: "Role inquiry",
          sent_date: "2026-12-01",
          follow_up_days: 5,
          status: "WAITING",
          notes: "",
          template_name: "",
        },
        "2026-12-07",
      ),
    ).toBe(true);

    const contact = await crm.createContact({
      name: "Priya",
      keep_in_touch_days: 14,
      last_contacted_date: "2026-11-01",
    });
    expect(isKeepInTouchDue(getContactPayload(contact), "2026-12-07")).toBe(true);

    await crm.logInteraction({
      contact_id: contact.id,
      interaction_date: "2026-12-07",
      channel: "CALL",
      summary: "Caught up on project",
    });
    const refreshed = await db.getEntity("contact", contact.id);
    expect(getContactPayload(refreshed!).last_contacted_date).toBe("2026-12-07");
    expect(isKeepInTouchDue(getContactPayload(refreshed!), "2026-12-07")).toBe(false);
  });

  it("generates cross-module review scorecards", async () => {
    await crm.createJobApp({
      company: "Anthropic",
      role: "SWE",
      stage: "APPLIED",
      applied_date: "2026-12-05",
    });
    const review = await crm.generateReviewSnapshot({
      period: "WEEKLY",
      period_label: "Week of Dec 1",
      start_date: "2026-12-01",
      end_date: "2026-12-07",
    });
    const p = getReviewSnapshotPayload(review);
    expect(p.jobs_applied).toBe(1);
    expect(p.summary_md).toContain("Week of Dec 1 Scorecard");
  });
});
