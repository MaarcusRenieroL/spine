import { describe, expect, it } from "vitest";
import { classifyJarvisToolTier, parseOfflineJarvisIntent, parseVoiceConfirmation } from "./policy";

describe("jarvis policy & offline intents", () => {
  it("classifies tools into 3 approval tiers", () => {
    expect(classifyJarvisToolTier({ tool: "spine_today_summary" }).tier).toBe(1);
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
    expect(parseOfflineJarvisIntent("find notes on my mac").toolCall).toEqual({
      tool: "mac_search_files",
      query: "notes",
    });
    expect(parseOfflineJarvisIntent("ask agent to run pnpm test").toolCall).toEqual({
      tool: "mac_delegate_agent",
      prompt: "run pnpm test",
    });
  });

  it("parses hands-free yes/no voice confirmations", () => {
    expect(parseVoiceConfirmation("yes go ahead")).toBe("approve");
    expect(parseVoiceConfirmation("Approve")).toBe("approve");
    expect(parseVoiceConfirmation("no cancel that")).toBe("deny");
    expect(parseVoiceConfirmation("what is the weather")).toBeNull();
  });
});
