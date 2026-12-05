import { describe, expect, it, vi } from "vitest";

vi.mock("expo-linking", () => ({
  parse: (url: string) => {
    const u = new URL(url);
    const queryParams: Record<string, string> = {};
    u.searchParams.forEach((v, k) => {
      queryParams[k] = v;
    });
    return { queryParams };
  },
}));

import { dispatchSystemHook, parseSystemHookUrl } from "../system-hooks";

describe("system-hooks", () => {
  it("parses share-capture and quick-action URLs", () => {
    expect(parseSystemHookUrl("spine://share-capture?source=selection&target=task")).toEqual({
      kind: "share_capture",
      source: "selection",
      text: null,
      url: null,
      target: "task",
    });

    expect(parseSystemHookUrl("spine://quick-action?kind=water&ml=250")).toEqual({
      kind: "quick_action",
      action: "water",
      amountMl: 250,
    });

    expect(parseSystemHookUrl("spine://quick-action?kind=jarvis")).toEqual({
      kind: "quick_action",
      action: "jarvis",
      amountMl: 250,
    });

    expect(parseSystemHookUrl("spine://live-action?action=pause")).toBeNull();
  });

  it("dispatches share_capture from native pending share into Universal Inbox", async () => {
    const captureInboxItem = vi.fn().mockResolvedValue({});
    const navigate = vi.fn();

    await dispatchSystemHook(
      { kind: "share_capture", source: "share", text: null, url: null, target: "inbox" },
      {
        consumePendingShare: vi.fn().mockResolvedValue({
          source: "share",
          text: null,
          url: "https://example.com/article",
          imageUri: null,
        }),
        captureInboxItem,
        logHydration: vi.fn(),
        hasActiveFocusSession: () => false,
        startFocusSession: vi.fn(),
        navigate,
      },
    );

    expect(captureInboxItem).toHaveBeenCalledWith({
      content_type: "LINK",
      raw_text: "https://example.com/article",
      url: "https://example.com/article",
    });
    expect(navigate).toHaveBeenCalledWith("/inbox");
  });

  it("dispatches quick_action water and focus flows", async () => {
    const logHydration = vi.fn().mockResolvedValue(undefined);
    const startFocusSession = vi.fn().mockResolvedValue(undefined);
    const navigate = vi.fn();

    await dispatchSystemHook(
      { kind: "quick_action", action: "water", amountMl: 250 },
      {
        consumePendingShare: vi.fn(),
        captureInboxItem: vi.fn(),
        logHydration,
        hasActiveFocusSession: () => false,
        startFocusSession,
        navigate,
        todayDate: "2026-12-14",
      },
    );

    expect(logHydration).toHaveBeenCalledWith("2026-12-14", 250);
    expect(navigate).toHaveBeenCalledWith("/modules/health");

    await dispatchSystemHook(
      { kind: "quick_action", action: "focus", amountMl: 250 },
      {
        consumePendingShare: vi.fn(),
        captureInboxItem: vi.fn(),
        logHydration,
        hasActiveFocusSession: () => false,
        startFocusSession,
        navigate,
      },
    );

    expect(startFocusSession).toHaveBeenCalledTimes(1);
    expect(navigate).toHaveBeenCalledWith("/modules/focus");

    const checkInHabit = vi.fn().mockResolvedValue(undefined);
    const habitIntent = parseSystemHookUrl("spine://quick-action?kind=habit-checkin&id=hab-1");
    expect(habitIntent).toEqual({
      kind: "quick_action",
      action: "habit-checkin",
      amountMl: 250,
      habitId: "hab-1",
    });
    if (habitIntent) {
      await dispatchSystemHook(habitIntent, {
        consumePendingShare: vi.fn(),
        captureInboxItem: vi.fn(),
        logHydration,
        checkInHabit,
        hasActiveFocusSession: () => false,
        startFocusSession,
        navigate,
        todayDate: "2026-12-14",
      });
    }
    expect(checkInHabit).toHaveBeenCalledWith("hab-1", "2026-12-14");
    expect(navigate).toHaveBeenCalledWith("/modules/habits");
  });
});
