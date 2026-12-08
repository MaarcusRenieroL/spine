import {
  type JarvisParsedIntent,
  type JarvisToolCall,
  JarvisToolCallSchema,
  parseOfflineJarvisIntent,
} from "./policy";

export type JarvisProvider = "nvidia" | "ollama" | "offline";

export interface JarvisLlmConfig {
  provider: JarvisProvider;
  nvidiaApiKey: string;
  nvidiaModel: string;
  ollamaUrl: string;
  ollamaModel: string;
}

export interface JarvisChatTurn {
  role: "user" | "assistant";
  content: string;
}

export const NVIDIA_DEFAULT_MODELS = [
  "meta/llama-3.3-70b-instruct",
  "deepseek-ai/deepseek-r1",
  "qwen/qwen2.5-coder-32b-instruct",
] as const;

const JARVIS_SYSTEM_PROMPT = `You are Jarvis, the voice-first personal assistant inside Spine (an offline-first Personal OS with Remote Mac control).
NEVER ask for or access Vault passwords/secrets.
Keep "reply" short, natural, and conversational (1-2 spoken sentences, no markdown bullets or code blocks).
When the user wants an action, respond ONLY with valid JSON matching:
{"reply": "<concise spoken message>", "toolCall": <optional tool object>}
Supported toolCall objects:
- {"tool":"spine_today_summary"}
- {"tool":"spine_create_task","title":"...","dueDate":"YYYY-MM-DD","priority":"MEDIUM"}
- {"tool":"spine_log_expense","amountInr":250,"description":"Coffee","category":"Food"}
- {"tool":"spine_log_water","amountMl":250}
- {"tool":"spine_start_focus","durationMinutes":25,"label":"Deep Work"}
- {"tool":"spine_capture_inbox","text":"..."}
- {"tool":"spine_create_automation","title":"...","triggerHour":9,"triggerMinute":0,"message":"..."}
- {"tool":"mac_delegate_agent","prompt":"...","agent":"agy|opencode|gemini|ollama"}
- {"tool":"mac_search_files","query":"..."}
- {"tool":"mac_desktop_action","action":{"kind":"open_app","appName":"Cursor"}} (also supports get_frontmost_app, list_running_apps, get_clipboard, get_volume, get_screen_context, open_url, set_volume, set_clipboard, media_control, run_shortcut, type_text, press_key, notify, run_applescript)
- {"tool":"mac_run_shell","command":"..."}
If no tool is needed, omit "toolCall".`;

export function parseJarvisLlmResponse(rawText: string): JarvisParsedIntent {
  const trimmed = rawText.trim();
  const fenceMatch = /```(?:json)?\s*([\s\S]*?)```/i.exec(trimmed);
  const candidate = (fenceMatch?.[1] ?? trimmed).trim();

  try {
    const parsed = JSON.parse(candidate) as { reply?: unknown; toolCall?: unknown };
    const reply =
      typeof parsed.reply === "string" && parsed.reply.trim().length > 0
        ? parsed.reply.trim()
        : "Done.";

    let toolCall: JarvisToolCall | undefined;
    if (parsed.toolCall !== undefined && parsed.toolCall !== null) {
      const checked = JarvisToolCallSchema.safeParse(parsed.toolCall);
      if (checked.success) {
        toolCall = checked.data;
      }
    }
    return { reply, toolCall };
  } catch {
    return { reply: trimmed || "I could not parse a response." };
  }
}

export async function callJarvisLlm(
  config: JarvisLlmConfig,
  history: readonly JarvisChatTurn[],
  userMessage: string,
  fetchImpl: typeof fetch = fetch,
): Promise<JarvisParsedIntent> {
  if (config.provider === "offline") {
    return parseOfflineJarvisIntent(userMessage);
  }

  const recent = history.slice(-8).map((m) => ({
    role: m.role,
    content: m.content,
  }));
  const messages = [
    { role: "system" as const, content: JARVIS_SYSTEM_PROMPT },
    ...recent,
    { role: "user" as const, content: userMessage },
  ];

  if (config.provider === "nvidia") {
    if (!config.nvidiaApiKey.trim()) {
      return parseOfflineJarvisIntent(userMessage);
    }
    const res = await fetchImpl("https://integrate.api.nvidia.com/v1/chat/completions", {
      method: "POST",
      headers: {
        "content-type": "application/json",
        authorization: `Bearer ${config.nvidiaApiKey.trim()}`,
      },
      body: JSON.stringify({
        model: config.nvidiaModel.trim() || NVIDIA_DEFAULT_MODELS[0],
        messages,
        temperature: 0.2,
        max_tokens: 700,
      }),
    });
    if (!res.ok) {
      throw new Error(`NVIDIA NIM returned HTTP ${res.status}`);
    }
    const json = (await res.json()) as {
      choices?: { message?: { content?: string | null } }[];
    };
    const content = json.choices?.[0]?.message?.content ?? "";
    return parseJarvisLlmResponse(content);
  }

  const base = config.ollamaUrl.trim().replace(/\/+$/, "");
  if (!base) {
    return parseOfflineJarvisIntent(userMessage);
  }
  const res = await fetchImpl(`${base}/api/chat`, {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({
      model: config.ollamaModel.trim() || "llama3.2",
      messages,
      stream: false,
    }),
  });
  if (!res.ok) {
    throw new Error(`Ollama returned HTTP ${res.status}`);
  }
  const json = (await res.json()) as { message?: { content?: string } };
  return parseJarvisLlmResponse(json.message?.content ?? "");
}
