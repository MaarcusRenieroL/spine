import { useEffect, useRef } from "react";
import { AppState } from "react-native";
import { readClipboardTotpCode } from "./clipboard";

/**
 * Checks the clipboard on mount and when the app returns to foreground.
 * If a fresh 6-digit TOTP code is present, invokes `onCode` once per unique code.
 */
export function useTotpAutoPaste(
  onCode: (code: string) => void,
  enabled = true,
  currentValue = "",
): void {
  const lastPastedRef = useRef<string | null>(null);
  const onCodeRef = useRef(onCode);
  onCodeRef.current = onCode;
  const currentRef = useRef(currentValue);
  currentRef.current = currentValue;

  useEffect(() => {
    if (!enabled) return;

    async function checkClipboard() {
      if (currentRef.current.trim().length > 0) return;
      const code = await readClipboardTotpCode();
      if (!code || code === lastPastedRef.current) return;
      lastPastedRef.current = code;
      onCodeRef.current(code);
    }

    void checkClipboard();
    const sub = AppState.addEventListener("change", (nextState) => {
      if (nextState === "active") void checkClipboard();
    });
    return () => sub.remove();
  }, [enabled]);
}
