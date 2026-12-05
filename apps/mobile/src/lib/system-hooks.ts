import { type DecryptedVaultItem, matchVaultItemsForAutofill, toDateString } from "@spine/core";
import * as Linking from "expo-linking";
import {
  type NativeAutofillEntry,
  type NativePendingShare,
  clearAutofillEntries,
  consumePendingShare,
  syncAutofillEntries,
} from "../../modules/spine-system-hooks";

export type SystemHookIntent =
  | {
      kind: "share_capture";
      source: "share" | "selection";
      text: string | null;
      url: string | null;
      target: "inbox" | "task" | "note";
    }
  | {
      kind: "quick_action";
      action: "focus" | "water" | "capture" | "cash-expense" | "habit-checkin" | "jarvis";
      amountMl: number;
      habitId?: string;
    };

export interface SystemHookDeps {
  consumePendingShare: () => Promise<NativePendingShare | null>;
  captureInboxItem: (input: {
    content_type: "TEXT" | "LINK";
    raw_text: string;
    url?: string | null;
  }) => Promise<unknown>;
  logHydration: (logDate: string, amountMl: number) => Promise<void>;
  checkInHabit?: (habitId: string, checkinDate: string) => Promise<void>;
  hasActiveFocusSession: () => boolean;
  startFocusSession: () => Promise<void>;
  openJarvis?: () => void;
  navigate: (route: string) => void;
  todayDate?: string;
}

/**
 * Parses `spine://share-capture` and `spine://quick-action` deep links into
 * strongly-typed system hook intents. Returns `null` for unrelated URLs.
 */
export function parseSystemHookUrl(url: string): SystemHookIntent | null {
  if (url.startsWith("spine://share-capture")) {
    const parsed = Linking.parse(url);
    const params = parsed.queryParams ?? {};
    const source = params.source === "selection" ? "selection" : "share";
    const text = typeof params.text === "string" && params.text.trim() ? params.text.trim() : null;
    const rawUrl = typeof params.url === "string" && params.url.trim() ? params.url.trim() : null;
    const targetParam = params.target;
    const target = targetParam === "task" || targetParam === "note" ? targetParam : "inbox";
    return { kind: "share_capture", source, text, url: rawUrl, target };
  }

  if (url.startsWith("spine://quick-action")) {
    const parsed = Linking.parse(url);
    const params = parsed.queryParams ?? {};
    const rawKind = typeof params.kind === "string" ? params.kind : "";
    if (
      rawKind !== "focus" &&
      rawKind !== "water" &&
      rawKind !== "capture" &&
      rawKind !== "cash-expense" &&
      rawKind !== "habit-checkin" &&
      rawKind !== "jarvis"
    ) {
      return null;
    }
    const rawMl = typeof params.ml === "string" ? Number(params.ml) : 250;
    const amountMl = Number.isFinite(rawMl) && rawMl > 0 ? Math.round(rawMl) : 250;
    const habitId =
      typeof params.id === "string" && params.id.trim() ? params.id.trim() : undefined;
    return { kind: "quick_action", action: rawKind, amountMl, habitId };
  }

  return null;
}

export async function dispatchSystemHook(
  intent: SystemHookIntent,
  deps: SystemHookDeps,
): Promise<void> {
  if (intent.kind === "share_capture") {
    const pending =
      intent.text === null && intent.url === null ? await deps.consumePendingShare() : null;
    const text = intent.text ?? pending?.text?.trim() ?? null;
    const sharedUrl = intent.url ?? pending?.url?.trim() ?? null;
    const rawText = text ?? sharedUrl ?? pending?.imageUri ?? "";
    if (rawText) {
      await deps.captureInboxItem({
        content_type: sharedUrl ? "LINK" : "TEXT",
        raw_text: rawText,
        url: sharedUrl,
      });
    }
    if (intent.target === "task") {
      deps.navigate("/modules/tasks");
    } else if (intent.target === "note") {
      deps.navigate("/modules/knowledge");
    } else {
      deps.navigate("/inbox");
    }
    return;
  }

  switch (intent.action) {
    case "focus": {
      if (!deps.hasActiveFocusSession()) {
        await deps.startFocusSession();
      }
      deps.navigate("/modules/focus");
      return;
    }
    case "water": {
      await deps.logHydration(deps.todayDate ?? toDateString(), intent.amountMl);
      deps.navigate("/modules/health");
      return;
    }
    case "capture": {
      deps.navigate("/inbox");
      return;
    }
    case "cash-expense": {
      deps.navigate("/modules/finance");
      return;
    }
    case "habit-checkin": {
      if (intent.habitId && deps.checkInHabit) {
        await deps.checkInHabit(intent.habitId, deps.todayDate ?? toDateString());
      }
      deps.navigate("/modules/habits");
      return;
    }
    case "jarvis": {
      deps.openJarvis?.();
      return;
    }
  }
}

export async function createLiveSystemHookDeps(
  navigate: (route: string) => void,
): Promise<SystemHookDeps> {
  const [
    { useInboxStore },
    { useHealthStore },
    { useFocusStore },
    { useHabitsStore },
    { useJarvisStore },
  ] = await Promise.all([
    import("../state/inbox-store"),
    import("../state/health-store"),
    import("../state/focus-store"),
    import("../state/habits-store"),
    import("../state/jarvis-store"),
  ]);

  return {
    consumePendingShare,
    captureInboxItem: (input) => useInboxStore.getState().captureItem(input),
    logHydration: (logDate, amountMl) => useHealthStore.getState().logHydration(logDate, amountMl),
    checkInHabit: (habitId, checkinDate) =>
      useHabitsStore.getState().toggleHabit(habitId, checkinDate),
    hasActiveFocusSession: () => useFocusStore.getState().activeSession !== null,
    startFocusSession: () =>
      useFocusStore.getState().startSession({
        mode: "POMODORO",
        label: "Quick Focus",
        planned_duration_sec: 25 * 60,
      }),
    openJarvis: () => useJarvisStore.getState().setOpen(true),
    navigate,
  };
}

/**
 * Projects unlocked Vault items into the native in-memory autofill store.
 * Never persists secrets to disk; `clearVaultAutofill` wipes them on lock.
 */
export async function syncVaultToAutofill(items: readonly DecryptedVaultItem[]): Promise<void> {
  const candidates = matchVaultItemsForAutofill(items, {
    kinds: ["LOGIN", "CARD", "IDENTITY"],
  });

  // `matchVaultItemsForAutofill` requires a query domain/package for LOGIN items;
  // for the native in-memory cache we project all unlocked LOGIN/CARD/IDENTITY items.
  const allEntries: NativeAutofillEntry[] = [];
  const seen = new Set<string>();

  for (const c of candidates) {
    if (c.type === "CARD" || c.type === "IDENTITY") {
      seen.add(c.id);
      allEntries.push({
        id: c.id,
        type: c.type,
        title: c.title,
        cardNumber: c.cardNumber,
        cardExpiry: c.cardExpiry,
        cardCvv: c.cardCvv,
        identityName: c.identityName,
        identityEmail: c.identityEmail,
        identityPhone: c.identityPhone,
        domains: c.domains,
        appIds: c.appIds,
      });
    }
  }

  for (const item of items) {
    if (item.item_type !== "LOGIN" || seen.has(item.id)) continue;
    const s = item.secret;
    const perItemCandidates = matchVaultItemsForAutofill([item], {
      domain: s.urls?.[0] ?? null,
      androidPackage: s.app_ids?.[0] ?? null,
    });
    const projected = perItemCandidates[0];
    allEntries.push({
      id: item.id,
      type: "LOGIN",
      title: s.title,
      username: projected?.username ?? (s.username?.trim() || s.email?.trim() || null),
      password: s.password ?? null,
      totpSecret: s.totp_secret?.trim() || null,
      domains: s.urls ?? [],
      appIds: s.app_ids ?? [],
    });
  }

  await syncAutofillEntries(allEntries);
}

export async function clearVaultAutofill(): Promise<void> {
  await clearAutofillEntries();
}
