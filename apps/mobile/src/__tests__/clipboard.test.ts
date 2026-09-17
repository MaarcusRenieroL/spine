import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const clipboard = vi.hoisted(() => ({ setStringAsync: vi.fn() }));

vi.mock("expo-clipboard", () => clipboard);

import {
  clearSensitiveClipboard,
  copySensitiveToClipboard,
  setSensitiveClipboardClearDuration,
} from "../lib/clipboard";

describe("sensitive clipboard handling", () => {
  beforeEach(() => {
    vi.useFakeTimers();
    clipboard.setStringAsync.mockReset();
    clipboard.setStringAsync.mockResolvedValue(true);
    setSensitiveClipboardClearDuration(20);
  });

  afterEach(() => {
    vi.useRealTimers();
  });

  it("wipes sensitive content after the configured delay", async () => {
    await copySensitiveToClipboard("secret");
    expect(clipboard.setStringAsync).toHaveBeenLastCalledWith("secret");

    await vi.advanceTimersByTimeAsync(20_000);
    expect(clipboard.setStringAsync).toHaveBeenLastCalledWith("");
  });

  it("uses the configured auto-clear delay", async () => {
    setSensitiveClipboardClearDuration(25);
    await copySensitiveToClipboard("secret");

    await vi.advanceTimersByTimeAsync(20_000);
    expect(clipboard.setStringAsync).toHaveBeenLastCalledWith("secret");

    await vi.advanceTimersByTimeAsync(5_000);
    expect(clipboard.setStringAsync).toHaveBeenLastCalledWith("");
  });

  it("keeps the existing cleanup timer when a later sensitive copy fails", async () => {
    await copySensitiveToClipboard("first secret");
    clipboard.setStringAsync.mockRejectedValueOnce(new Error("clipboard unavailable"));

    await copySensitiveToClipboard("second secret");
    await vi.advanceTimersByTimeAsync(20_000);

    expect(clipboard.setStringAsync).toHaveBeenLastCalledWith("");
  });

  it("wipes sensitive content immediately when the Vault locks", async () => {
    await copySensitiveToClipboard("secret");
    await clearSensitiveClipboard();

    expect(clipboard.setStringAsync).toHaveBeenLastCalledWith("");
    await vi.advanceTimersByTimeAsync(20_000);
    expect(clipboard.setStringAsync).toHaveBeenCalledTimes(2);
  });

  it("does not let a pending sensitive write repopulate the clipboard after a clear", async () => {
    let resolvePendingWrite!: (value: boolean) => void;
    clipboard.setStringAsync
      .mockImplementationOnce(
        () =>
          new Promise<boolean>((resolve) => {
            resolvePendingWrite = resolve;
          }),
      )
      .mockResolvedValueOnce(true);

    const copy = copySensitiveToClipboard("secret");
    await Promise.resolve();
    expect(clipboard.setStringAsync).toHaveBeenCalledTimes(1);
    expect(clipboard.setStringAsync).toHaveBeenLastCalledWith("secret");

    const clear = clearSensitiveClipboard();
    resolvePendingWrite(true);
    await Promise.all([copy, clear]);

    expect(clipboard.setStringAsync).toHaveBeenCalledTimes(2);
    expect(clipboard.setStringAsync).toHaveBeenLastCalledWith("");

    await vi.advanceTimersByTimeAsync(20_000);
    expect(clipboard.setStringAsync).toHaveBeenCalledTimes(2);
  });
});
