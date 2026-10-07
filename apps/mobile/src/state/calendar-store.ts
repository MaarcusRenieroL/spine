import {
  type CalendarOverlayToggle,
  CalendarService,
  type CreateCalendarEventInput,
  type LocalEntityRecord,
  type UpdateCalendarEventInput,
  evaluateCalendarBlockingAlerts,
  exportEventsToIcs,
  parseIcsEvents,
  seedMockCalendarData,
} from "@spine/core";
import { create } from "zustand";
import { getLocalDb, getLocalDbScopeId } from "../lib/local-db";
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

export interface CalendarState {
  loading: boolean;
  saving: boolean;
  error: string | null;
  allEvents: LocalEntityRecord[];
  overlaysEnabled: CalendarOverlayToggle;
  gcalStatus: GcalStatus | null;
  gcalBusy: boolean;
  lastScopeId: string | null;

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
  seedSampleData: () => Promise<number>;
  fetchGcalStatus: () => Promise<void>;
  getGcalAuthUrl: () => Promise<string | null>;
  syncGcalNow: () => Promise<{ ok: boolean; message: string }>;
  disconnectGcal: () => Promise<void>;
}

function getApiAuth() {
  const { serverUrl, tokens } = useAuthStore.getState();
  const base = serverUrl?.replace(/\/$/, "") ?? "";
  const accessToken = tokens?.access_token ?? "";
  return { base, accessToken };
}

export const useCalendarStore = create<CalendarState>((set, get) => ({
  loading: false,
  saving: false,
  error: null,
  allEvents: [],
  overlaysEnabled: { tasks: true, habits: true, finance: true },
  gcalStatus: null,
  gcalBusy: false,
  lastScopeId: null,

  loadEvents: async () => {
    set({ loading: true, error: null });
    try {
      const db = await getLocalDb();
      const scopeId = getLocalDbScopeId();
      const service = new CalendarService(db);
      const evalRes = await evaluateCalendarBlockingAlerts(db);
      if (evalRes.createdAlertIds.length > 0) {
        await useAlertStore.getState().loadAlerts();
      }
      const allEvents = await service.listAllEvents();
      set({ allEvents, loading: false, lastScopeId: scopeId });
    } catch (err) {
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

  createEvent: async (input) => {
    set({ saving: true, error: null });
    try {
      const db = await getLocalDb();
      const service = new CalendarService(db);
      const created = await service.createEvent(input);
      const allEvents = await service.listAllEvents();
      set({ allEvents, saving: false });
      await useSyncStore.getState().hydrateSyncStatus();
      return created;
    } catch (err) {
      set({
        saving: false,
        error: err instanceof Error ? err.message : "Failed to create event",
      });
      return null;
    }
  },

  updateEvent: async (id, patch) => {
    set({ saving: true, error: null });
    try {
      const db = await getLocalDb();
      const service = new CalendarService(db);
      await service.updateEvent(id, patch);
      const allEvents = await service.listAllEvents();
      set({ allEvents, saving: false });
      await useSyncStore.getState().hydrateSyncStatus();
    } catch (err) {
      set({
        saving: false,
        error: err instanceof Error ? err.message : "Failed to update event",
      });
    }
  },

  deleteEvent: async (id) => {
    set({ saving: true, error: null });
    try {
      const db = await getLocalDb();
      const service = new CalendarService(db);
      await service.deleteEvent(id);
      const allEvents = await service.listAllEvents();
      set({ allEvents, saving: false });
      await useSyncStore.getState().hydrateSyncStatus();
    } catch (err) {
      set({
        saving: false,
        error: err instanceof Error ? err.message : "Failed to delete event",
      });
    }
  },

  scheduleTaskBlock: async (params) => {
    set({ saving: true, error: null });
    try {
      const db = await getLocalDb();
      const service = new CalendarService(db);
      const created = await service.createTimeBlockForTask(params);
      const allEvents = await service.listAllEvents();
      set({ allEvents, saving: false });
      await useSyncStore.getState().hydrateSyncStatus();
      return created;
    } catch (err) {
      set({
        saving: false,
        error: err instanceof Error ? err.message : "Failed to schedule time block",
      });
      return null;
    }
  },

  applyTemplate: async (templateId, date) => {
    set({ saving: true, error: null });
    try {
      const db = await getLocalDb();
      const service = new CalendarService(db);
      const created = await service.applyRoutineTemplate(templateId, date);
      const allEvents = await service.listAllEvents();
      set({ allEvents, saving: false });
      await useSyncStore.getState().hydrateSyncStatus();
      return created.length;
    } catch (err) {
      set({
        saving: false,
        error: err instanceof Error ? err.message : "Failed to apply template",
      });
      return 0;
    }
  },

  importIcsText: async (icsText) => {
    const parsed = parseIcsEvents(icsText);
    if (parsed.length === 0) return 0;
    set({ saving: true, error: null });
    try {
      const db = await getLocalDb();
      const service = new CalendarService(db);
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
      const allEvents = await service.listAllEvents();
      set({ allEvents, saving: false });
      await useSyncStore.getState().hydrateSyncStatus();
      return parsed.length;
    } catch (err) {
      set({
        saving: false,
        error: err instanceof Error ? err.message : "Failed to import .ics",
      });
      return 0;
    }
  },

  exportIcsText: () => {
    return exportEventsToIcs(get().allEvents);
  },

  seedSampleData: async () => {
    set({ saving: true, error: null });
    try {
      const db = await getLocalDb();
      const res = await seedMockCalendarData(db);
      const service = new CalendarService(db);
      const allEvents = await service.listAllEvents();
      set({ allEvents, saving: false });
      await useSyncStore.getState().hydrateSyncStatus();
      return res.createdCount;
    } catch (err) {
      set({
        saving: false,
        error: err instanceof Error ? err.message : "Failed to seed calendar data",
      });
      return 0;
    }
  },

  fetchGcalStatus: async () => {
    const { base, accessToken } = getApiAuth();
    if (!base || !accessToken) return;
    try {
      const res = await fetch(`${base}/api/v1/calendar/gcal/status`, {
        headers: { Authorization: `Bearer ${accessToken}` },
      });
      if (res.ok) {
        const data = (await res.json()) as GcalStatus;
        set({ gcalStatus: data });
      }
    } catch {
      // Offline — keep existing status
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
    set({ gcalBusy: true });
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
    const { base, accessToken } = getApiAuth();
    if (!base || !accessToken) return;
    set({ gcalBusy: true });
    try {
      await fetch(`${base}/api/v1/calendar/gcal/disconnect`, {
        method: "POST",
        headers: { Authorization: `Bearer ${accessToken}` },
      });
      await get().fetchGcalStatus();
    } finally {
      set({ gcalBusy: false });
    }
  },
}));

registerPostSyncHook(() => useCalendarStore.getState().loadEvents());
