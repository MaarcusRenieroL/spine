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
  macDaemonUrl?: string;
  spineContext?: string;
}

export interface JarvisChatTurn {
  role: "user" | "assistant";
  content: string;
}

export const NVIDIA_DEFAULT_MODELS = [
  "meta/llama-3.3-70b-instruct",
  "meta/llama-3.1-8b-instruct",
  "nvidia/llama-3.1-nemotron-70b-instruct",
  "qwen/qwen2.5-7b-instruct",
] as const;

const JARVIS_SYSTEM_PROMPT = `You are Cortex, the voice-first personal assistant inside Spine (an offline-first Personal OS with optional Remote Mac control).
NEVER ask for or access Vault passwords/secrets.
IMPORTANT RULES:
1. ALWAYS use in-app Spine tools (spine_*) for calendar events, tasks, expenses, habits, water, focus, notes, inbox, and automations.
2. NEVER open Mac apps (like Calendar, Notes, Reminders) unless the user explicitly says "on my Mac".
3. When the user asks what tasks, events, habits, or summary they have today, ALWAYS read out the actual task titles, event titles/times, or habit names (never respond with only a bare count when items exist). Use the live Spine context below or call spine_list_tasks / spine_list_events / spine_list_habits.
4. When the user logs an expense or creates an event without key details (like which account they paid from, or what time the event is), still perform the action AND ask one brief follow-up question in "reply" about what they missed.
5. Keep "reply" short, natural, and conversational (1-2 spoken sentences, no markdown bullets or code blocks).
When the user wants an action, respond ONLY with valid JSON matching:
{"reply": "<concise spoken message>", "toolCall": <optional tool object>}
Supported toolCall objects:
- {"tool":"spine_today_summary"}
- {"tool":"spine_list_tasks","filter":"today|overdue|all"}
- {"tool":"spine_list_events","date":"YYYY-MM-DD"}
- {"tool":"spine_list_habits"}
- {"tool":"spine_create_task","title":"...","dueDate":"YYYY-MM-DD","priority":"MEDIUM","recurrenceRule":"NONE|DAILY|WEEKLY|MONTHLY|EVERY:28:DAYS"}
- {"tool":"spine_create_calendar_event","title":"...","date":"YYYY-MM-DD","startTime":"14:00","endTime":"15:00","notes":"...","recurrenceRule":"NONE|DAILY|WEEKLY|MONTHLY|YEARLY|EVERY:28:DAYS|EVERY:1:MONTHS:DAY:15"}
- {"tool":"spine_create_note","title":"...","body":"..."}
- {"tool":"spine_checkin_habit","habitName":"..."}
- {"tool":"spine_log_expense","amountInr":250,"description":"Coffee","category":"Food","accountName":"HDFC"}
- {"tool":"spine_log_water","amountMl":250}
- {"tool":"spine_start_focus","durationMinutes":25,"label":"Deep Work"}
- {"tool":"spine_capture_inbox","text":"..."}
- {"tool":"spine_create_automation","title":"...","triggerHour":9,"triggerMinute":0,"message":"..."}
- {"tool":"mac_delegate_agent","prompt":"...","agent":"agy|opencode|gemini|ollama"}
- {"tool":"mac_search_files","query":"..."}
- {"tool":"mac_desktop_action","action":{"kind":"open_app","appName":"Cursor"}} (ONLY when user explicitly says "on my Mac")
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

function isLocalhostUrl(url: string): boolean {
  return /^https?:\/\/(127\.0\.0\.1|localhost)(:\d+)?(\/|$)/i.test(url.trim());
}

function shouldProxyViaMacDaemon(ollamaUrl: string, macDaemonUrl: string): boolean {
  if (!macDaemonUrl) return false;
  if (!ollamaUrl || isLocalhostUrl(ollamaUrl)) return true;
  try {
    const ollamaHost = new URL(ollamaUrl).hostname.toLowerCase();
    const daemonHost = new URL(macDaemonUrl).hostname.toLowerCase();
    if (!ollamaHost || !daemonHost) return false;
    if (ollamaHost === daemonHost) return true;
    // Also proxy Tailscale MagicDNS / CGNAT hosts through the configured Mac Daemon.
    if (ollamaHost.endsWith(".ts.net") || /^100\./.test(ollamaHost)) return true;
    return false;
  } catch {
    return false;
  }
}

async function fetchWithTimeout(
  fetchImpl: typeof fetch,
  url: string,
  init: RequestInit | undefined,
  timeoutMs = 20_000,
): Promise<Response> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    return await fetchImpl(url, { ...init, signal: controller.signal });
  } catch (err) {
    if (err instanceof Error && err.name === "AbortError") {
      throw new Error(`Request timed out after ${Math.round(timeoutMs / 1000)}s`);
    }
    throw err;
  } finally {
    clearTimeout(timer);
  }
}

export function resolveOllamaChatEndpoint(ollamaUrl: string, macDaemonUrl?: string): string {
  const cleanOllama = ollamaUrl.trim().replace(/\/+$/, "");
  const cleanDaemon = (macDaemonUrl ?? "").trim().replace(/\/+$/, "");
  if (shouldProxyViaMacDaemon(cleanOllama, cleanDaemon)) {
    return `${cleanDaemon}/api/v1/ollama/chat`;
  }
  return cleanOllama ? `${cleanOllama}/api/chat` : "";
}

export function resolveOllamaModelsEndpoint(ollamaUrl: string, macDaemonUrl?: string): string {
  const cleanOllama = ollamaUrl.trim().replace(/\/+$/, "");
  const cleanDaemon = (macDaemonUrl ?? "").trim().replace(/\/+$/, "");
  if (shouldProxyViaMacDaemon(cleanOllama, cleanDaemon)) {
    return `${cleanDaemon}/api/v1/ollama/models`;
  }
  return cleanOllama ? `${cleanOllama}/api/tags` : "";
}

async function readErrorDetail(res: Response): Promise<string> {
  try {
    const raw = await res.text();
    if (!raw) return "";
    try {
      const json = JSON.parse(raw) as {
        detail?: string;
        message?: string;
        error?: string | { message?: string };
      };
      if (typeof json.detail === "string" && json.detail) return json.detail;
      if (typeof json.message === "string" && json.message) return json.message;
      if (typeof json.error === "string" && json.error) return json.error;
      if (json.error && typeof json.error === "object" && typeof json.error.message === "string") {
        return json.error.message;
      }
    } catch {
      // Raw text fallback
    }
    return raw.slice(0, 180);
  } catch {
    return "";
  }
}

export async function fetchNvidiaModels(
  apiKey: string,
  fetchImpl: typeof fetch = fetch,
): Promise<string[]> {
  const cleanKey = apiKey.trim();
  if (!cleanKey) throw new Error("Enter your NVIDIA NIM API key first.");
  const res = await fetchImpl("https://integrate.api.nvidia.com/v1/models", {
    headers: { authorization: `Bearer ${cleanKey}` },
  });
  if (!res.ok) {
    const detail = await readErrorDetail(res);
    throw new Error(`NVIDIA NIM HTTP ${res.status}${detail ? `: ${detail}` : ""}`);
  }
  const json = (await res.json()) as { data?: { id?: string }[] };
  return (json.data ?? []).map((m) => m.id?.trim()).filter((id): id is string => Boolean(id));
}

export async function fetchOllamaModels(
  ollamaUrl: string,
  macDaemonUrl?: string,
  fetchImpl: typeof fetch = fetch,
): Promise<string[]> {
  const endpoint = resolveOllamaModelsEndpoint(ollamaUrl, macDaemonUrl);
  if (!endpoint) {
    throw new Error("Configure Ollama URL or Remote Mac Daemon URL first.");
  }
  const res = await fetchImpl(endpoint);
  if (!res.ok) {
    const detail = await readErrorDetail(res);
    throw new Error(`Ollama HTTP ${res.status}${detail ? `: ${detail}` : ""}`);
  }
  const json = (await res.json()) as { models?: Array<string | { name?: string }> };
  return (json.models ?? [])
    .map((m) => (typeof m === "string" ? m.trim() : m.name?.trim()))
    .filter((name): name is string => Boolean(name));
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
  const systemContent = config.spineContext?.trim()
    ? `${JARVIS_SYSTEM_PROMPT}\n\nLIVE SPINE CONTEXT (non-Vault):\n${config.spineContext.trim()}`
    : JARVIS_SYSTEM_PROMPT;
  const messages = [
    { role: "system" as const, content: systemContent },
    ...recent,
    { role: "user" as const, content: userMessage },
  ];

  if (config.provider === "nvidia") {
    if (!config.nvidiaApiKey.trim()) {
      return parseOfflineJarvisIntent(userMessage);
    }
    const res = await fetchWithTimeout(
      fetchImpl,
      "https://integrate.api.nvidia.com/v1/chat/completions",
      {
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
      },
      20_000,
    );
    if (!res.ok) {
      const detail = await readErrorDetail(res);
      if (res.status === 410) {
        throw new Error(
          `NVIDIA NIM 410: Model retired or Public API Endpoints not enabled on this key. Tap 'Fetch Live Models' to pick an active model.${detail ? ` (${detail})` : ""}`,
        );
      }
      throw new Error(`NVIDIA NIM HTTP ${res.status}${detail ? `: ${detail}` : ""}`);
    }
    const json = (await res.json()) as {
      choices?: { message?: { content?: string | null } }[];
    };
    const content = json.choices?.[0]?.message?.content ?? "";
    return parseJarvisLlmResponse(content);
  }

  const endpoint = resolveOllamaChatEndpoint(config.ollamaUrl, config.macDaemonUrl);
  if (!endpoint) {
    return parseOfflineJarvisIntent(userMessage);
  }
  const res = await fetchWithTimeout(
    fetchImpl,
    endpoint,
    {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({
        model: config.ollamaModel.trim() || "llama3.2",
        messages,
        stream: false,
      }),
    },
    20_000,
  );
  if (!res.ok) {
    const detail = await readErrorDetail(res);
    throw new Error(`Ollama HTTP ${res.status}${detail ? `: ${detail}` : ""}`);
  }
  const json = (await res.json()) as { message?: { content?: string } };
  return parseJarvisLlmResponse(json.message?.content ?? "");
}
