import { getDaemonUrl } from "./api";
import { type WsEvent, WsEventSchema } from "./types";

export async function connectDaemonWs(
  onEvent: (evt: WsEvent) => void,
  onStatusChange?: (connected: boolean) => void,
): Promise<() => void> {
  let closedByCaller = false;
  let activeWs: WebSocket | null = null;
  let retryTimer: ReturnType<typeof setTimeout> | null = null;

  const scheduleReconnect = () => {
    if (closedByCaller || retryTimer) return;
    retryTimer = setTimeout(() => {
      retryTimer = null;
      void openSocket();
    }, 4000);
  };

  const initialUrl = await getDaemonUrl();
  if (!initialUrl) {
    onStatusChange?.(false);
    return () => {
      closedByCaller = true;
    };
  }

  const openSocket = async () => {
    if (closedByCaller) return;
    try {
      const httpUrl = await getDaemonUrl();
      if (closedByCaller || !httpUrl) {
        onStatusChange?.(false);
        return;
      }
      const wsUrl = `${httpUrl.replace(/^http/, "ws")}/api/v1/ws`;
      const ws = new WebSocket(wsUrl);
      activeWs = ws;

      ws.onopen = () => onStatusChange?.(true);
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
        onStatusChange?.(false);
        scheduleReconnect();
      };
    } catch {
      onStatusChange?.(false);
      scheduleReconnect();
    }
  };

  void openSocket();

  return () => {
    closedByCaller = true;
    if (retryTimer) {
      clearTimeout(retryTimer);
      retryTimer = null;
    }
    activeWs?.close();
  };
}
