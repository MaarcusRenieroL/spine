import { describe, expect, it, vi } from "vitest";
import {
  DesktopActionSchema,
  type ExecRunner,
  classifyDesktopActionTier,
  executeDesktopAction,
} from "./actions.js";

describe("desktop actions", () => {
  it("validates action schemas and rejects non-http URLs", () => {
    expect(DesktopActionSchema.safeParse({ kind: "get_frontmost_app" }).success).toBe(true);
    expect(
      DesktopActionSchema.safeParse({ kind: "open_url", url: "https://github.com" }).success,
    ).toBe(true);
    expect(
      DesktopActionSchema.safeParse({ kind: "open_url", url: "file:///etc/passwd" }).success,
    ).toBe(false);
    expect(DesktopActionSchema.safeParse({ kind: "set_volume", level: 150 }).success).toBe(false);
  });

  it("classifies actions into tiers 1, 2, and 3", () => {
    expect(classifyDesktopActionTier({ kind: "get_frontmost_app" })).toBe(1);
    expect(classifyDesktopActionTier({ kind: "list_running_apps" })).toBe(1);
    expect(classifyDesktopActionTier({ kind: "open_app", appName: "Xcode" })).toBe(2);
    expect(classifyDesktopActionTier({ kind: "set_volume", level: 40 })).toBe(2);
    expect(classifyDesktopActionTier({ kind: "run_applescript", script: 'say "hi"' })).toBe(3);
  });

  it("executes actions via execFile runner without shell interpolation", async () => {
    const runner = vi.fn<ExecRunner>(async (cmd) => {
      if (cmd === "osascript") return { stdout: "Cursor\n", stderr: "" };
      return { stdout: "", stderr: "" };
    });

    const frontmost = await executeDesktopAction({ kind: "get_frontmost_app" }, runner);
    expect(frontmost).toEqual({
      ok: true,
      tier: 1,
      output: "Cursor",
      data: { app: "Cursor" },
    });

    const opened = await executeDesktopAction({ kind: "open_app", appName: "Terminal" }, runner);
    expect(opened.output).toBe("Opened Terminal");
    expect(runner).toHaveBeenCalledWith("open", ["-a", "Terminal"]);

    const clip = await executeDesktopAction({ kind: "set_clipboard", text: "hello" }, runner);
    expect(clip.output).toBe("Copied text to Mac clipboard");
    expect(runner).toHaveBeenCalledWith("pbcopy", [], "hello");
  });
});
