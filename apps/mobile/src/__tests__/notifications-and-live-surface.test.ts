import { describe, expect, it, vi } from "vitest";

vi.mock("react-native", () => ({
  Platform: { OS: "ios" },
}));

import { selectLiveSurfaceState } from "../lib/live-surface";
import { buildScheduledNotificationDescriptors, sanitizeForOsSurface } from "../lib/notifications";
import { timeBlockSchema } from "../schemas/app-form-schemas";
import { financeIouFormSchema, splitwiseExpenseSchema } from "../schemas/finance-schemas";
import { vaultItemEditorSchema } from "../schemas/vault-item-schemas";

describe("Notifications & Live Surface privacy + priority", () => {
  it("redacts Vault, encrypted Journal, and INR amounts from OS surfaces", () => {
    expect(sanitizeForOsSurface("vault", "GitHub Password & TOTP")).toBe("Vault Security Notice");
    expect(sanitizeForOsSurface("journal_encrypted", "Secret thoughts")).toBe(
      "Daily Journal Reminder",
    );
    expect(sanitizeForOsSurface("finance_card", "HDFC ₹42,350 due")).toBe("Credit Card Bill Due");
    expect(sanitizeForOsSurface("finance_loan", "Car EMI Rs. 23,000")).toBe("EMI Payment Due");
    expect(sanitizeForOsSurface("task", "Pay ₹1500 to landlord")).toBe(
      "Pay [redacted] to landlord",
    );
  });

  it("enforces strict 2-tier priority ladder: HARD_BLOCK > FOCUS > null", () => {
    const nowMs = 1_700_000_000_000;
    const focusRecord = {
      id: "focus-1",
      entity_type: "focus_session" as const,
      created_at_ms: nowMs,
      updated_at_ms: nowMs,
      deleted_at_ms: null,
      version: 1,
      server_seq: null,
      payload: {
        mode: "POMODORO",
        label: "Deep Work",
        planned_duration_sec: 1500,
        actual_duration_sec: 0,
        status: "RUNNING",
        strict_lock: true,
        started_at_ms: nowMs,
        resumed_at_ms: nowMs,
      },
    };

    const hardBlock = {
      id: "alert-1",
      created_at_ms: nowMs,
      updated_at_ms: nowMs,
      deleted_at_ms: null,
      version: 1,
      server_seq: null,
      title: "Overdue Task",
      message: "Finish it",
      severity: "HARD_BLOCK" as const,
      required_action_type: "complete_task",
      required_entity_type: "task" as const,
      required_entity_id: "t-1",
      snooze_count: 0,
      max_snoozes: 2,
      status: "ACTIVE" as const,
      triggered_at_ms: nowMs,
      snoozed_until_ms: null,
      resolved_at_ms: null,
      override_reason: null,
    };

    // Both active -> HARD_BLOCK wins with #EF4444
    const top = selectLiveSurfaceState({
      activeHardBlock: hardBlock,
      activeFocusSession: focusRecord,
      nowMs,
    });
    expect(top?.kind).toBe("HARD_BLOCK");
    expect(top?.accent).toBe("#EF4444");

    // Only focus active -> FOCUS wins with #000000
    const focusOnly = selectLiveSurfaceState({
      activeHardBlock: null,
      activeFocusSession: focusRecord,
      nowMs: nowMs + 60_000,
    });
    expect(focusOnly?.kind).toBe("FOCUS");
    expect(focusOnly?.accent).toBe("#000000");

    // Neither active, but Gym Rest active -> GYM_REST wins
    const restOnly = selectLiveSurfaceState({
      activeHardBlock: null,
      activeFocusSession: null,
      activeGymRest: {
        id: "rest-1",
        exerciseName: "Bench Press",
        endsAtMs: nowMs + 60_000,
        totalSec: 90,
      },
      nowMs,
    });
    expect(restOnly?.kind).toBe("GYM_REST");
    expect(restOnly?.title).toBe("Bench Press");

    // Focus overrides Gym Rest
    const focusOverRest = selectLiveSurfaceState({
      activeHardBlock: null,
      activeFocusSession: focusRecord,
      activeGymRest: {
        id: "rest-1",
        exerciseName: "Bench Press",
        endsAtMs: nowMs + 60_000,
        totalSec: 90,
      },
      nowMs,
    });
    expect(focusOverRest?.kind).toBe("FOCUS");

    // Expired Gym Rest -> null
    expect(
      selectLiveSurfaceState({
        activeHardBlock: null,
        activeFocusSession: null,
        activeGymRest: {
          id: "rest-1",
          exerciseName: "Bench Press",
          endsAtMs: nowMs - 1000,
          totalSec: 90,
        },
        nowMs,
      }),
    ).toBeNull();

    // None active -> null
    expect(
      selectLiveSurfaceState({ activeHardBlock: null, activeFocusSession: null, nowMs }),
    ).toBeNull();
  });

  it("builds local scheduled notification descriptors without private data", () => {
    const nowMs = new Date(2026, 11, 6, 8, 0, 0).getTime();
    const descriptors = buildScheduledNotificationDescriptors({
      nowMs,
      tasks: [
        {
          id: "t1",
          title: "Submit report",
          due_date: "2026-12-06",
          due_time_hhmm: "11:00",
          status: "TODO",
        },
      ],
      events: [],
      habits: [],
      financeDue: [{ id: "cc1", kind: "finance_card", dueAtMs: nowMs + 3_600_000 }],
      alerts: [],
      activeFocus: {
        id: "f1",
        label: "Sprint",
        status: "RUNNING",
        endsAtMs: nowMs + 1_500_000,
      },
    });
    expect(descriptors).toHaveLength(3);
    expect(descriptors.some((d) => d.title === "Credit Card Bill Due")).toBe(true);
    expect(descriptors.some((d) => d.categoryIdentifier === "TASK_REMINDER")).toBe(true);
    expect(descriptors.some((d) => d.categoryIdentifier === "FOCUS_COMPLETE")).toBe(true);
  });

  it("validates new Zod form schemas", () => {
    expect(
      timeBlockSchema.safeParse({
        selectedTaskId: "t1",
        date: "2026-12-06",
        startTime: "10:00",
        endTime: "09:00",
      }).success,
    ).toBe(false);

    expect(
      splitwiseExpenseSchema.safeParse({
        expTitle: "Dinner",
        expAmount: "1000",
        expPaidBy: "You",
        expMode: "PERCENT",
        selectedParticipants: ["You", "Rahul"],
        customValues: { You: "60", Rahul: "30" },
      }).success,
    ).toBe(false);

    expect(
      financeIouFormSchema.safeParse({
        iouPerson: "Rahul",
        iouDirection: "LENT",
        iouAmount: "500",
        iouDueDate: "",
        iouNote: "",
        iouBlockingAlert: false,
      }).success,
    ).toBe(true);

    expect(
      vaultItemEditorSchema.safeParse({
        itemType: "WIFI",
        title: "Home WiFi",
        vaultName: "Personal",
        tagsText: "",
        notes: "",
        expiryInput: "",
        rotationDays: "none",
        isFavorite: false,
        travelHidden: false,
        username: "",
        email: "",
        password: "",
        urlsText: "",
        totpSecret: "",
        cardholderName: "",
        cardNumber: "",
        cardBrand: "",
        expMonth: "",
        expYear: "",
        cvv: "",
        pin: "",
        bankName: "",
        accountNumber: "",
        ifsc: "",
        upiId: "",
        customerId: "",
        fullName: "",
        phone: "",
        dob: "",
        address: "",
        secretKind: "",
        secretValue: "",
        publicKey: "",
        host: "",
        ssid: "",
        wifiPassword: "",
        wifiSecurity: "WPA",
        documentKind: "",
        documentNumber: "",
        issuedDate: "",
        issuer: "",
        serviceName: "",
        recoveryCodesText: "",
        rpId: "",
        credentialId: "",
        userHandle: "",
      }).success,
    ).toBe(false);
  });
});
