import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const clipboard = vi.hoisted(() => ({
  setStringAsync: vi.fn(),
  getStringAsync: vi.fn(),
}));

vi.mock("expo-clipboard", () => clipboard);

import {
  clearSensitiveClipboard,
  copySensitiveToClipboard,
  setSensitiveClipboardClearDuration,
} from "../lib/clipboard";

describe("sensitive clipboard handling", () => {
  /** Stand-in for the real system clipboard. */
  let board: string;

  beforeEach(() => {
    vi.useFakeTimers();
    board = "";
    clipboard.setStringAsync.mockReset();
    clipboard.getStringAsync.mockReset();
    clipboard.setStringAsync.mockImplementation(async (text: string) => {
      board = text;
      return true;
    });
    clipboard.getStringAsync.mockImplementation(async () => board);
    setSensitiveClipboardClearDuration(20);
  });

  afterEach(() => {
    vi.useRealTimers();
  });

  /** Simulates the user copying something else, from this app or another. */
  function userCopies(text: string) {
    board = text;
  }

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
    clipboard.setStringAsync.mockImplementationOnce(() => Promise.reject(new Error("unavailable")));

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
      .mockImplementationOnce(async (text: string) => {
        board = text;
        return true;
      });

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

  // The bug this file exists to pin down: locking the Vault used to write an
  // empty string no matter what was on the clipboard.

  it("leaves the clipboard untouched when nothing sensitive was ever copied", async () => {
    userCopies("a password for my bank's website");
    await clearSensitiveClipboard();

    expect(clipboard.setStringAsync).not.toHaveBeenCalled();
    expect(board).toBe("a password for my bank's website");
  });

  it("leaves the clipboard untouched when a prior copy was already cleared", async () => {
    await copySensitiveToClipboard("secret");
    await clearSensitiveClipboard();
    expect(clipboard.setStringAsync).toHaveBeenCalledTimes(2);

    userCopies("something else entirely");
    await clearSensitiveClipboard();

    expect(clipboard.setStringAsync).toHaveBeenCalledTimes(2);
    expect(board).toBe("something else entirely");
  });

  it("does not wipe the user's own copy that replaced a secret", async () => {
    await copySensitiveToClipboard("secret");
    userCopies("1Z999AA10123456784");
    await clearSensitiveClipboard();

    expect(clipboard.setStringAsync).toHaveBeenCalledTimes(1);
    expect(board).toBe("1Z999AA10123456784");
  });

  it("does not wipe the user's own copy when the auto-clear delay elapses", async () => {
    await copySensitiveToClipboard("secret");
    userCopies("order #4471");
    await vi.advanceTimersByTimeAsync(20_000);

    expect(clipboard.setStringAsync).toHaveBeenCalledTimes(1);
    expect(board).toBe("order #4471");
  });

  it("still wipes an empty clipboard after a sensitive copy", async () => {
    await copySensitiveToClipboard("secret");
    board = "";
    await clearSensitiveClipboard();

    expect(clipboard.setStringAsync).toHaveBeenCalledTimes(2);
  });

  it("fails closed when the clipboard cannot be read", async () => {
    await copySensitiveToClipboard("secret");
    clipboard.getStringAsync.mockRejectedValueOnce(new Error("not focused"));

    await clearSensitiveClipboard();

    expect(clipboard.setStringAsync).toHaveBeenLastCalledWith("");
  });
});
