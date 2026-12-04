import { execFile as execFileCb } from "node:child_process";
import { promisify } from "node:util";
import { z } from "zod";

const execFileAsync = promisify(execFileCb);

export const DesktopActionSchema = z.discriminatedUnion("kind", [
  z.object({ kind: z.literal("get_frontmost_app") }),
  z.object({ kind: z.literal("list_running_apps") }),
  z.object({ kind: z.literal("get_clipboard") }),
  z.object({ kind: z.literal("get_volume") }),
  z.object({ kind: z.literal("get_screen_context") }),
  z.object({ kind: z.literal("open_app"), appName: z.string().trim().min(1).max(120) }),
  z.object({
    kind: z.literal("open_url"),
    url: z
      .string()
      .trim()
      .url()
      .refine((v) => /^https?:\/\//i.test(v), "Only http(s) URLs are supported"),
  }),
  z.object({
    kind: z.literal("set_volume"),
    level: z.number().int().min(0).max(100).optional(),
    muted: z.boolean().optional(),
  }),
  z.object({ kind: z.literal("set_clipboard"), text: z.string().max(10_000) }),
  z.object({
    kind: z.literal("media_control"),
    action: z.enum(["play_pause", "next", "previous"]),
  }),
  z.object({
    kind: z.literal("run_shortcut"),
    name: z.string().trim().min(1).max(120),
    input: z.string().max(2000).optional(),
  }),
  z.object({ kind: z.literal("type_text"), text: z.string().min(1).max(1000) }),
  z.object({
    kind: z.literal("press_key"),
    key: z.string().trim().min(1).max(40),
    modifiers: z.array(z.enum(["command", "shift", "option", "control"])).optional(),
  }),
  z.object({
    kind: z.literal("notify"),
    title: z.string().trim().min(1).max(120),
    message: z.string().trim().min(1).max(500),
  }),
  z.object({ kind: z.literal("run_applescript"), script: z.string().trim().min(1).max(5000) }),
]);

export type DesktopAction = z.infer<typeof DesktopActionSchema>;

export type DesktopActionTier = 1 | 2 | 3;

export const DESKTOP_CAPABILITIES: readonly {
  kind: DesktopAction["kind"];
  tier: DesktopActionTier;
}[] = [
  { kind: "get_frontmost_app", tier: 1 },
  { kind: "list_running_apps", tier: 1 },
  { kind: "get_clipboard", tier: 1 },
  { kind: "get_volume", tier: 1 },
  { kind: "get_screen_context", tier: 1 },
  { kind: "open_app", tier: 2 },
  { kind: "open_url", tier: 2 },
  { kind: "set_volume", tier: 2 },
  { kind: "set_clipboard", tier: 2 },
  { kind: "media_control", tier: 2 },
  { kind: "run_shortcut", tier: 2 },
  { kind: "type_text", tier: 2 },
  { kind: "press_key", tier: 2 },
  { kind: "notify", tier: 2 },
  { kind: "run_applescript", tier: 3 },
] as const;

export function classifyDesktopActionTier(action: DesktopAction): DesktopActionTier {
  switch (action.kind) {
    case "get_frontmost_app":
    case "list_running_apps":
    case "get_clipboard":
    case "get_volume":
    case "get_screen_context":
      return 1;
    case "run_applescript":
      return 3;
    default:
      return 2;
  }
}

export type ExecRunner = (
  cmd: string,
  args: string[],
  stdinText?: string,
) => Promise<{ stdout: string; stderr: string }>;

const defaultRunner: ExecRunner = async (cmd, args, stdinText) => {
  if (stdinText !== undefined) {
    const { spawn } = await import("node:child_process");
    return new Promise((resolve, reject) => {
      const child = spawn(cmd, args, { stdio: ["pipe", "pipe", "pipe"] });
      let stdout = "";
      let stderr = "";
      child.stdout.on("data", (chunk: Buffer) => {
        stdout += chunk.toString("utf8");
      });
      child.stderr.on("data", (chunk: Buffer) => {
        stderr += chunk.toString("utf8");
      });
      child.on("error", reject);
      child.on("close", (code) => {
        if (code === 0) {
          resolve({ stdout, stderr });
        } else {
          reject(new Error(stderr.trim() || `${cmd} exited with code ${code}`));
        }
      });
      child.stdin.write(stdinText);
      child.stdin.end();
    });
  }
  const { stdout, stderr } = await execFileAsync(cmd, args, { timeout: 15_000 });
  return { stdout, stderr };
};

function escapeAppleScriptString(value: string): string {
  return value.replace(/\\/g, "\\\\").replace(/"/g, '\\"').replace(/\r|\n/g, " ");
}

export interface DesktopActionResult {
  ok: true;
  tier: DesktopActionTier;
  output: string;
  data?: unknown;
}

export async function executeDesktopAction(
  action: DesktopAction,
  runner: ExecRunner = defaultRunner,
): Promise<DesktopActionResult> {
  const tier = classifyDesktopActionTier(action);

  switch (action.kind) {
    case "get_frontmost_app": {
      const { stdout } = await runner("osascript", [
        "-e",
        'tell application "System Events" to get name of first application process whose frontmost is true',
      ]);
      const app = stdout.trim();
      return { ok: true, tier, output: app || "Unknown", data: { app } };
    }

    case "list_running_apps": {
      const { stdout } = await runner("osascript", [
        "-e",
        'tell application "System Events" to get name of every application process whose background only is false',
      ]);
      const apps = stdout
        .split(",")
        .map((s) => s.trim())
        .filter(Boolean);
      return { ok: true, tier, output: apps.join(", "), data: { apps } };
    }

    case "get_clipboard": {
      const { stdout } = await runner("pbpaste", []);
      return { ok: true, tier, output: stdout, data: { text: stdout } };
    }

    case "get_volume": {
      const { stdout } = await runner("osascript", ["-e", "get volume settings"]);
      return { ok: true, tier, output: stdout.trim(), data: { raw: stdout.trim() } };
    }

    case "get_screen_context": {
      const { stdout } = await runner("osascript", [
        "-e",
        'tell application "System Events" to tell (first application process whose frontmost is true) to get {name, title of front window}',
      ]);
      const context = stdout.trim();
      return { ok: true, tier, output: context, data: { context } };
    }

    case "open_app": {
      await runner("open", ["-a", action.appName]);
      return { ok: true, tier, output: `Opened ${action.appName}` };
    }

    case "open_url": {
      await runner("open", [action.url]);
      return { ok: true, tier, output: `Opened ${action.url}` };
    }

    case "set_volume": {
      const clauses: string[] = [];
      if (action.level !== undefined) clauses.push(`output volume ${action.level}`);
      if (action.muted !== undefined) clauses.push(`output muted ${action.muted}`);
      const script = clauses.length > 0 ? `set volume ${clauses.join(" ")}` : "get volume settings";
      await runner("osascript", ["-e", script]);
      return { ok: true, tier, output: "Updated Mac volume" };
    }

    case "set_clipboard": {
      await runner("pbcopy", [], action.text);
      return { ok: true, tier, output: "Copied text to Mac clipboard" };
    }

    case "media_control": {
      const keyCode = action.action === "play_pause" ? 16 : action.action === "next" ? 17 : 18;
      // 16=play/pause, 17=next, 18=previous via System Events or Music fallback
      const script =
        action.action === "play_pause"
          ? 'tell application "System Events" to key code 49'
          : `tell application "Music" to ${action.action === "next" ? "next track" : "previous track"}`;
      void keyCode;
      await runner("osascript", ["-e", script]);
      return { ok: true, tier, output: `Media: ${action.action}` };
    }

    case "run_shortcut": {
      const args = ["run", action.name];
      if (action.input !== undefined) {
        args.push("--input-path", "-");
      }
      const { stdout } = await runner("shortcuts", args, action.input);
      return { ok: true, tier, output: stdout.trim() || `Ran shortcut "${action.name}"` };
    }

    case "type_text": {
      const safe = escapeAppleScriptString(action.text);
      await runner("osascript", ["-e", `tell application "System Events" to keystroke "${safe}"`]);
      return { ok: true, tier, output: "Typed text on Mac" };
    }

    case "press_key": {
      const safeKey = escapeAppleScriptString(action.key);
      const mods = (action.modifiers ?? []).map((m) => `${m} down`).join(", ");
      const usingClause = mods ? ` using {${mods}}` : "";
      await runner("osascript", [
        "-e",
        `tell application "System Events" to keystroke "${safeKey}"${usingClause}`,
      ]);
      return { ok: true, tier, output: `Pressed ${action.key}` };
    }

    case "notify": {
      const title = escapeAppleScriptString(action.title);
      const msg = escapeAppleScriptString(action.message);
      await runner("osascript", ["-e", `display notification "${msg}" with title "${title}"`]);
      return { ok: true, tier, output: `Displayed notification: ${action.title}` };
    }

    case "run_applescript": {
      const { stdout } = await runner("osascript", ["-e", action.script]);
      return { ok: true, tier, output: stdout.trim() || "AppleScript executed" };
    }
  }
}
