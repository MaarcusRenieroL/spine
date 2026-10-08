import {
  type CalendarOverlayToggle,
  CalendarService,
  type CreateCalendarEventInput,
  type LocalEntityRecord,
  type UpdateCalendarEventInput,
  evaluateCalendarBlockingAlerts,
  exportEventsToIcs,
  parseIcsEvents,
} from "@spine/core";
import { create } from "zustand";
import { getLocalDb } from "../lib/local-db";
import { createScopeGuard, triggerBackgroundSync } from "../lib/store-scope";
import { useAlertStore } from "./alert-store";
import { useAuthStore } from "./auth-store";
import { registerPostSyncHook, useSyncStore } from "./sync-store";

export interface GcalStatus {
  configured: boolean;
  connected: boolean;
  email: string | null;
  calendar_id: string;
  last_synced_at_ms: number | null;
}

interface CalendarAccountState {
  scopeId: string | null;
  loading: boolean;
  saving: boolean;
  error: string | null;
  allEvents: LocalEntityRecord[];
  overlaysEnabled: CalendarOverlayToggle;
  gcalStatus: GcalStatus | null;
  gcalBusy: boolean;
}

export interface CalendarState extends CalendarAccountState {
  loadEvents: () => Promise<void>;
  toggleOverlay: (key: keyof CalendarOverlayToggle) => void;
  createEvent: (input: CreateCalendarEventInput) => Promise<LocalEntityRecord | null>;
  updateEvent: (id: string, patch: UpdateCalendarEventInput) => Promise<void>;
  deleteEvent: (id: string) => Promise<void>;
  scheduleTaskBlock: (params: {
    taskId: string;
    taskTitle: string;
    date: string;
    startTimeHhmm: string;
    endTimeHhmm: string;
  }) => Promise<LocalEntityRecord | null>;
  applyTemplate: (templateId: string, date: string) => Promise<number>;
  importIcsText: (icsText: string) => Promise<number>;
  exportIcsText: () => string;
  fetchGcalStatus: () => Promise<void>;
  getGcalAuthUrl: () => Promise<string | null>;
  syncGcalNow: () => Promise<{ ok: boolean; message: string }>;
  disconnectGcal: () => Promise<void>;
  clearError: () => void;
  resetCalendarState: () => void;
}

function emptyCalendarState(scopeId: string | null): CalendarAccountState {
  return {
    scopeId,
    loading: false,
    saving: false,
    error: null,
    allEvents: [],
    overlaysEnabled: { tasks: true, habits: true, finance: true },
    gcalStatus: null,
    gcalBusy: false,
  };
}

const guard = createScopeGuard<CalendarAccountState>(emptyCalendarState);

function getApiAuth() {
  const { serverUrl, tokens } = useAuthStore.getState();
  const base = serverUrl?.replace(/\/$/, "") ?? "";
  const accessToken = tokens?.access_token ?? "";
  return { base, accessToken };
}

export const useCalendarStore = create<CalendarState>((set, get) => {
  async function runMutation<T>(
    fallbackMsg: string,
    defaultReturn: T,
    fn: (service: CalendarService) => Promise<T>,
  ): Promise<T> {
    const op = guard.capture();
    guard.bind(set, get, op.scopeId);
    set({ saving: true, error: null });
    try {
      const db = await getLocalDb(op.scopeId);
      const service = new CalendarService(db);
      const result = await fn(service);
      if (!guard.isCurrent(op)) {
        guard.discardIfStale(op, set, get);
        return defaultReturn;
      }
      const allEvents = await service.listAllEvents();
      if (!guard.isCurrent(op)) {
        guard.discardIfStale(op, set, get);
        return defaultReturn;
      }
      set({ allEvents, saving: false });
      triggerBackgroundSync(op.scopeId);
      return result;
    } catch (err) {
      if (!guard.isCurrent(op)) {
        guard.discardIfStale(op, set, get);
        return defaultReturn;
      }
      set({
        saving: false,
        error: err instanceof Error ? err.message : fallbackMsg,
      });
      return defaultReturn;
    }
  }

  return {
    ...emptyCalendarState(null),

    clearError: () => set({ error: null }),

    resetCalendarState: () => {
      guard.bumpEpoch();
      set(emptyCalendarState(null));
    },

    loadEvents: async () => {
      const op = guard.capture();
      guard.bind(set, get, op.scopeId);
      set({ loading: true, error: null });
      try {
        const db = await getLocalDb(op.scopeId);
        const service = new CalendarService(db);
        const evalRes = await evaluateCalendarBlockingAlerts(db);
        if (!guard.isCurrent(op)) {
          guard.discardIfStale(op, set, get);
          return;
        }
        if (evalRes.createdAlertIds.length > 0) {
          await useAlertStore.getState().loadAlerts();
          if (!guard.isCurrent(op)) {
            guard.discardIfStale(op, set, get);
            return;
          }
        }
        const allEvents = await service.listAllEvents();
        if (!guard.isCurrent(op)) {
          guard.discardIfStale(op, set, get);
          return;
        }
        set({ allEvents, loading: false });
      } catch (err) {
        if (!guard.isCurrent(op)) {
          guard.discardIfStale(op, set, get);
          return;
        }
        set({
          loading: false,
          error: err instanceof Error ? err.message : "Failed to load calendar",
        });
      }
    },

    toggleOverlay: (key) => {
      set((s) => ({
        overlaysEnabled: {
          ...s.overlaysEnabled,
          [key]: !s.overlaysEnabled[key],
        },
      }));
    },

    createEvent: (input) =>
      runMutation<LocalEntityRecord | null>("Failed to create event", null, (service) =>
        service.createEvent(input),
      ),

    updateEvent: (id, patch) =>
      runMutation<void>("Failed to update event", undefined, async (service) => {
        await service.updateEvent(id, patch);
      }),

    deleteEvent: (id) =>
      runMutation<void>("Failed to delete event", undefined, async (service) => {
        await service.deleteEvent(id);
      }),

    scheduleTaskBlock: (params) =>
      runMutation<LocalEntityRecord | null>("Failed to schedule time block", null, (service) =>
        service.createTimeBlockForTask(params),
      ),

    applyTemplate: (templateId, date) =>
      runMutation<number>("Failed to apply template", 0, async (service) => {
        const created = await service.applyRoutineTemplate(templateId, date);
        return created.length;
      }),

    importIcsText: async (icsText) => {
      const parsed = parseIcsEvents(icsText);
      if (parsed.length === 0) return 0;
      return runMutation<number>("Failed to import .ics", 0, async (service) => {
        for (const item of parsed) {
          await service.createEvent({
            title: item.title,
            description_md: item.description_md,
            location: item.location,
            start_date: item.start_date,
            end_date: item.end_date,
            start_time_hhmm: item.start_time_hhmm,
            end_time_hhmm: item.end_time_hhmm,
            is_all_day: item.is_all_day,
            recurrence_rule: item.recurrence_rule,
            ics_uid: item.ics_uid,
          });
        }
        return parsed.length;
      });
    },

    exportIcsText: () => exportEventsToIcs(get().allEvents),

    fetchGcalStatus: async () => {
      const op = guard.capture();
      const { base, accessToken } = getApiAuth();
      if (!base || !accessToken) return;
      try {
        const res = await fetch(`${base}/api/v1/calendar/gcal/status`, {
          headers: { Authorization: `Bearer ${accessToken}` },
        });
        if (!guard.isCurrent(op)) return;
        if (!res.ok) {
          set({ error: `Google Calendar status check failed (${res.status}).` });
          return;
        }
        const data = (await res.json()) as GcalStatus;
        if (!guard.isCurrent(op)) return;
        set({ gcalStatus: data });
      } catch {
        // Offline — keep existing status without crashing
      }
    },

    getGcalAuthUrl: async () => {
      const { base, accessToken } = getApiAuth();
      if (!base || !accessToken) return null;
      try {
        const res = await fetch(`${base}/api/v1/calendar/gcal/auth-url`, {
          headers: { Authorization: `Bearer ${accessToken}` },
        });
        const data = (await res.json()) as { url?: string; error?: string };
        if (!res.ok || !data.url) {
          set({ error: data.error ?? "Google Calendar OAuth is not configured on this server." });
          return null;
        }
        return data.url;
      } catch {
        set({ error: "Could not reach Spine server." });
        return null;
      }
    },

    syncGcalNow: async () => {
      const { base, accessToken } = getApiAuth();
      if (!base || !accessToken) {
        return { ok: false, message: "Sign in to a Spine server to sync Google Calendar." };
      }
      set({ gcalBusy: true, error: null });
      try {
        const res = await fetch(`${base}/api/v1/calendar/gcal/sync`, {
          method: "POST",
          headers: { Authorization: `Bearer ${accessToken}` },
        });
        const data = (await res.json()) as {
          pulled?: number;
          pushed?: number;
          deleted?: number;
          error?: string;
        };
        if (!res.ok) {
          set({ gcalBusy: false });
          return { ok: false, message: data.error ?? "Google Calendar sync failed." };
        }
        await useSyncStore.getState().syncNow();
        await get().fetchGcalStatus();
        await get().loadEvents();
        set({ gcalBusy: false });
        return {
          ok: true,
          message: `Synced: pulled ${data.pulled ?? 0}, pushed ${data.pushed ?? 0}, removed ${data.deleted ?? 0}.`,
        };
      } catch {
        set({ gcalBusy: false });
        return { ok: false, message: "Could not reach Spine server." };
      }
    },

    disconnectGcal: async () => {
      const op = guard.capture();
      const { base, accessToken } = getApiAuth();
      if (!base || !accessToken) return;
      set({ gcalBusy: true, error: null });
      try {
        const res = await fetch(`${base}/api/v1/calendar/gcal/disconnect`, {
          method: "POST",
          headers: { Authorization: `Bearer ${accessToken}` },
        });
        if (!guard.isCurrent(op)) return;
        if (!res.ok) {
          const data = (await res.json().catch(() => ({}))) as { error?: string };
          set({
            gcalBusy: false,
            error: data.error ?? `Failed to disconnect Google Calendar (${res.status}).`,
          });
          return;
        }
        await get().fetchGcalStatus();
      } catch (err) {
        if (!guard.isCurrent(op)) return;
        set({
          error: err instanceof Error ? err.message : "Could not reach Spine server.",
        });
      } finally {
        if (guard.isCurrent(op)) {
          set({ gcalBusy: false });
        }
      }
    },
  };
});

registerPostSyncHook(() => useCalendarStore.getState().loadEvents());
