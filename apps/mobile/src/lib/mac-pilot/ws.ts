import { AppState } from "react-native";
import { getDaemonUrl } from "./api";
import { type WsEvent, WsEventSchema } from "./types";

const BASE_RETRY_MS = 4_000;
const MAX_RETRY_MS = 60_000;

export async function connectDaemonWs(
  onEvent: (evt: WsEvent) => void,
  onStatusChange?: (connected: boolean) => void,
): Promise<() => void> {
  let closedByCaller = false;
  let activeWs: WebSocket | null = null;
  let retryTimer: ReturnType<typeof setTimeout> | null = null;
  let retryAttempt = 0;

  const clearRetry = () => {
    if (retryTimer) {
      clearTimeout(retryTimer);
      retryTimer = null;
    }
  };

  const scheduleReconnect = () => {
    if (closedByCaller || retryTimer) return;
    if (AppState.currentState !== "active") return;
    const exp = Math.min(MAX_RETRY_MS, BASE_RETRY_MS * 2 ** retryAttempt);
    const jitter = Math.floor(Math.random() * 1_000);
    retryAttempt = Math.min(retryAttempt + 1, 5);
    retryTimer = setTimeout(() => {
      retryTimer = null;
      void openSocket();
    }, exp + jitter);
  };

  const initialUrl = await getDaemonUrl();
  if (!initialUrl) {
    onStatusChange?.(false);
    return () => {
      closedByCaller = true;
    };
  }

  const openSocket = async () => {
    if (closedByCaller || AppState.currentState !== "active") return;
    try {
      const httpUrl = await getDaemonUrl();
      if (closedByCaller || !httpUrl) {
        onStatusChange?.(false);
        return;
      }
      const wsUrl = `${httpUrl.replace(/^http/, "ws")}/api/v1/ws`;
      const ws = new WebSocket(wsUrl);
      activeWs = ws;

      ws.onopen = () => {
        retryAttempt = 0;
        onStatusChange?.(true);
      };
      ws.onmessage = (msg) => {
        try {
          const parsed = WsEventSchema.safeParse(JSON.parse(String(msg.data)));
          if (parsed.success) {
            onEvent(parsed.data);
          }
        } catch {
          // ignore malformed frames
        }
      };
      ws.onerror = () => {
        onStatusChange?.(false);
      };
      ws.onclose = () => {
        activeWs = null;
        onStatusChange?.(false);
        scheduleReconnect();
      };
    } catch {
      onStatusChange?.(false);
      scheduleReconnect();
    }
  };

  const appStateSub = AppState.addEventListener("change", (nextState) => {
    if (closedByCaller) return;
    if (nextState === "active") {
      clearRetry();
      retryAttempt = 0;
      if (!activeWs) {
        void openSocket();
      }
    } else {
      clearRetry();
      activeWs?.close();
      activeWs = null;
    }
  });

  void openSocket();

  return () => {
    closedByCaller = true;
    clearRetry();
    appStateSub.remove();
    activeWs?.close();
    activeWs = null;
  };
}
