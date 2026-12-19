import { describe, expect, it } from "vitest";
import {
  classifyJarvisToolTier,
  computeDefaultEndTime,
  normalizeHhmmTime,
  normalizeIsoDate,
  parseOfflineJarvisIntent,
  parseVoiceConfirmation,
  shouldTriggerMorningBriefing,
} from "./policy";

describe("jarvis policy & offline intents", () => {
  it("classifies tools into 3 approval tiers", () => {
    expect(classifyJarvisToolTier({ tool: "spine_today_summary" }).tier).toBe(1);
    expect(classifyJarvisToolTier({ tool: "spine_list_tasks", filter: "today" }).tier).toBe(1);
    expect(classifyJarvisToolTier({ tool: "spine_list_events" }).tier).toBe(1);
    expect(classifyJarvisToolTier({ tool: "spine_list_habits" }).tier).toBe(1);
    expect(
      classifyJarvisToolTier({
        tool: "mac_desktop_action",
        action: { kind: "get_frontmost_app" },
      }).tier,
    ).toBe(1);
    expect(
      classifyJarvisToolTier({
        tool: "spine_create_task",
        title: "Ship release",
      }).tier,
    ).toBe(2);
    expect(
      classifyJarvisToolTier({
        tool: "mac_delegate_agent",
        prompt: "Fix failing tests",
      }).tier,
    ).toBe(2);
    expect(
      classifyJarvisToolTier({
        tool: "mac_search_files",
        query: "notes",
      }).tier,
    ).toBe(1);
    expect(
      classifyJarvisToolTier({
        tool: "mac_run_shell",
        command: "rm -rf /tmp/test",
      }).tier,
    ).toBe(3);
    expect(
      classifyJarvisToolTier({
        tool: "mac_desktop_action",
        action: { kind: "run_applescript", script: 'say "hello"' },
      }).tier,
    ).toBe(3);
  });

  it("parses deterministic offline Spine & Mac intents", () => {
    expect(parseOfflineJarvisIntent("Start focus 45m").toolCall).toEqual({
      tool: "spine_start_focus",
      durationMinutes: 45,
    });
    expect(parseOfflineJarvisIntent("Log 500ml water").toolCall).toEqual({
      tool: "spine_log_water",
      amountMl: 500,
    });
    expect(parseOfflineJarvisIntent("spent 240 on coffee").toolCall).toEqual({
      tool: "spine_log_expense",
      amountInr: 240,
      description: "coffee",
    });
    expect(parseOfflineJarvisIntent("open Cursor on mac").toolCall).toEqual({
      tool: "mac_desktop_action",
      action: { kind: "open_app", appName: "Cursor" },
    });
    expect(parseOfflineJarvisIntent("create a calendar event Dentist").toolCall).toEqual({
      tool: "spine_create_calendar_event",
      title: "Dentist",
    });
    expect(parseOfflineJarvisIntent("add Dentist to my calendar at 5:30pm").toolCall).toEqual({
      tool: "spine_create_calendar_event",
      title: "Dentist",
      startTime: "17:30",
    });
    expect(
      parseOfflineJarvisIntent("add period tracker to my calendar every 28 days").toolCall,
    ).toEqual({
      tool: "spine_create_calendar_event",
      title: "period tracker",
      recurrenceRule: "EVERY:28:DAYS",
    });
    expect(parseOfflineJarvisIntent("find notes on my mac").toolCall).toEqual({
      tool: "mac_search_files",
      query: "notes",
    });
    expect(parseOfflineJarvisIntent("what tasks do I have for today").toolCall).toEqual({
      tool: "spine_list_tasks",
      filter: "today",
    });
    expect(parseOfflineJarvisIntent("list my overdue tasks").toolCall).toEqual({
      tool: "spine_list_tasks",
      filter: "overdue",
    });
    expect(parseOfflineJarvisIntent("what events do I have today").toolCall).toEqual({
      tool: "spine_list_events",
    });
    expect(parseOfflineJarvisIntent("what habits do I have").toolCall).toEqual({
      tool: "spine_list_habits",
    });
    expect(parseOfflineJarvisIntent("ask agent to run pnpm test").toolCall).toEqual({
      tool: "mac_delegate_agent",
      prompt: "run pnpm test",
    });
  });

  it("triggers morning briefing only once per morning on first open", () => {
    const morning = new Date(2026, 11, 18, 9, 30, 0);
    const afternoon = new Date(2026, 11, 18, 15, 0, 0);
    expect(shouldTriggerMorningBriefing(morning, null)).toBe(true);
    expect(shouldTriggerMorningBriefing(morning, "2026-12-17")).toBe(true);
    expect(shouldTriggerMorningBriefing(morning, "2026-12-18")).toBe(false);
    expect(shouldTriggerMorningBriefing(afternoon, null)).toBe(false);
  });

  it("normalizes LLM and voice dates and times safely", () => {
    const ref = new Date(2026, 11, 18, 9, 0, 0);
    expect(normalizeIsoDate("2026-12-20", ref)).toBe("2026-12-20");
    expect(normalizeIsoDate("today", ref)).toBe("2026-12-18");
    expect(normalizeIsoDate("tomorrow", ref)).toBe("2026-12-19");
    expect(normalizeIsoDate("not-a-date", ref)).toBe("2026-12-18");

    expect(normalizeHhmmTime("9:30")).toBe("09:30");
    expect(normalizeHhmmTime("3pm")).toBe("15:00");
    expect(normalizeHhmmTime("3:15 PM")).toBe("15:15");
    expect(normalizeHhmmTime("12am")).toBe("00:00");
    expect(normalizeHhmmTime("12pm")).toBe("12:00");
    expect(normalizeHhmmTime("14:00:00")).toBe("14:00");
    expect(normalizeHhmmTime("invalid")).toBeNull();

    expect(computeDefaultEndTime("15:00")).toBe("16:00");
    expect(computeDefaultEndTime("23:30")).toBe("23:59");
  });

  it("parses hands-free yes/no voice confirmations", () => {
    expect(parseVoiceConfirmation("yes go ahead")).toBe("approve");
    expect(parseVoiceConfirmation("Approve")).toBe("approve");
    expect(parseVoiceConfirmation("no cancel that")).toBe("deny");
    expect(parseVoiceConfirmation("what is the weather")).toBeNull();
  });
});
