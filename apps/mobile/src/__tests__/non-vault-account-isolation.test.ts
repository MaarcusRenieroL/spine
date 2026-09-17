import type {
  AutomationRuleRecord,
  AutomationRunRecord,
  BlockingAlertRecord,
  UniversalInboxItemRecord,
} from "@spine/types";
import { beforeEach, describe, expect, it, vi } from "vitest";

const coreMocks = vi.hoisted(() => ({
  reactivateExpiredSnoozes: vi.fn(),
  listAlerts: vi.fn(),
  getActiveBlockingAlert: vi.fn(),
  createAlert: vi.fn(),
  snooze: vi.fn(),
  complete: vi.fn(),
  emergencyOverride: vi.fn(),
  listInbox: vi.fn(),
  getCounts: vi.fn(),
  capture: vi.fn(),
  triage: vi.fn(),
  archive: vi.fn(),
  reopen: vi.fn(),
  delete: vi.fn(),
  listRules: vi.fn(),
  listRuns: vi.fn(),
  createRule: vi.fn(),
  toggleRule: vi.fn(),
  deleteRule: vi.fn(),
  dispatchEvent: vi.fn(),
}));

const localDbState = vi.hoisted(() => ({ scopeId: "scope-a" }));
const localDbMocks = vi.hoisted(() => ({
  getLocalDb: vi.fn(),
  getLocalDbScopeId: vi.fn(),
}));

const syncMocks = vi.hoisted(() => ({
  hydrateSyncStatus: vi.fn(),
  syncNow: vi.fn(),
}));

vi.mock("@spine/core", () => ({
  BlockingAlertService: class {
    reactivateExpiredSnoozes = coreMocks.reactivateExpiredSnoozes;
    listAlerts = coreMocks.listAlerts;
    getActiveBlockingAlert = coreMocks.getActiveBlockingAlert;
    createAlert = coreMocks.createAlert;
    snooze = coreMocks.snooze;
    complete = coreMocks.complete;
    emergencyOverride = coreMocks.emergencyOverride;
  },
  AutomationEngine: class {
    listRules = coreMocks.listRules;
    listRuns = coreMocks.listRuns;
    createRule = coreMocks.createRule;
    toggleRule = coreMocks.toggleRule;
    deleteRule = coreMocks.deleteRule;
    dispatchEvent = coreMocks.dispatchEvent;
  },
  EntityLinkService: class {},
  InboxService: class {
    list = coreMocks.listInbox;
    getCounts = coreMocks.getCounts;
    capture = coreMocks.capture;
    triage = coreMocks.triage;
    archive = coreMocks.archive;
    reopen = coreMocks.reopen;
    delete = coreMocks.delete;
  },
}));

vi.mock("../lib/local-db", () => ({
  getLocalDb: localDbMocks.getLocalDb,
  getLocalDbScopeId: localDbMocks.getLocalDbScopeId,
}));

vi.mock("../state/sync-store", () => ({
  registerPostSyncHook: vi.fn(),
  useSyncStore: {
    getState: () => ({
      hydrateSyncStatus: syncMocks.hydrateSyncStatus,
      syncNow: syncMocks.syncNow,
    }),
  },
}));

import { isBlockingAlertForAccount, useAlertStore } from "../state/alert-store";
import { useAutomationStore } from "../state/automation-store";
import { useInboxStore } from "../state/inbox-store";

const alert: BlockingAlertRecord = {
  id: "alert-a",
  created_at_ms: 1,
  updated_at_ms: 1,
  deleted_at_ms: null,
  version: 1,
  server_seq: null,
  title: "Account A alert",
  message: "This belongs to account A.",
  severity: "HARD_BLOCK",
  required_action_type: "manual_check_in",
  required_entity_type: null,
  required_entity_id: null,
  snooze_count: 0,
  max_snoozes: 1,
  status: "ACTIVE",
  triggered_at_ms: 1,
  snoozed_until_ms: null,
  resolved_at_ms: null,
  override_reason: null,
};

const inboxItem: UniversalInboxItemRecord = {
  id: "inbox-a",
  created_at_ms: 1,
  updated_at_ms: 1,
  deleted_at_ms: null,
  version: 1,
  server_seq: null,
  content_type: "TEXT",
  raw_text: "Account A inbox item",
  url: null,
  media_ref: null,
  triaged_to_type: null,
  triaged_to_id: null,
  status: "PENDING",
};

const automationRule: AutomationRuleRecord = {
  id: "rule-a",
  created_at_ms: 1,
  updated_at_ms: 1,
  deleted_at_ms: null,
  version: 1,
  server_seq: null,
  name: "Account A rule",
  is_enabled: true,
  trigger_event: "inbox.item_captured",
  condition_json: "{}",
  action_json: "{}",
};

const automationRun: AutomationRunRecord = {
  id: "run-a",
  rule_id: "rule-a",
  trigger_event: "inbox.item_captured",
  status: "SUCCESS",
  executed_at_ms: 1,
  error_text: null,
};

function deferred<T>() {
  let resolve!: (value: T | PromiseLike<T>) => void;
  const promise = new Promise<T>((res) => {
    resolve = res;
  });
  return { promise, resolve };
}

describe("non-Vault mobile store account isolation", () => {
  beforeEach(() => {
    localDbState.scopeId = "scope-a";
    localDbMocks.getLocalDb.mockReset().mockResolvedValue({});
    localDbMocks.getLocalDbScopeId.mockReset().mockImplementation(() => localDbState.scopeId);

    for (const mock of Object.values(coreMocks)) mock.mockReset();
    coreMocks.reactivateExpiredSnoozes.mockResolvedValue(undefined);
    coreMocks.listAlerts.mockResolvedValue([]);
    coreMocks.getActiveBlockingAlert.mockResolvedValue(null);
    coreMocks.createAlert.mockResolvedValue(alert);
    coreMocks.snooze.mockResolvedValue(undefined);
    coreMocks.complete.mockResolvedValue(undefined);
    coreMocks.emergencyOverride.mockResolvedValue(undefined);
    coreMocks.listInbox.mockResolvedValue([]);
    coreMocks.getCounts.mockResolvedValue({ pending: 0, triaged: 0, archived: 0, total: 0 });
    coreMocks.capture.mockResolvedValue(inboxItem);
    coreMocks.triage.mockResolvedValue(undefined);
    coreMocks.archive.mockResolvedValue(undefined);
    coreMocks.reopen.mockResolvedValue(undefined);
    coreMocks.delete.mockResolvedValue(undefined);
    coreMocks.listRules.mockResolvedValue([]);
    coreMocks.listRuns.mockResolvedValue([]);
    coreMocks.createRule.mockResolvedValue(automationRule);
    coreMocks.toggleRule.mockResolvedValue(undefined);
    coreMocks.deleteRule.mockResolvedValue(undefined);
    coreMocks.dispatchEvent.mockResolvedValue(undefined);

    syncMocks.hydrateSyncStatus.mockReset().mockResolvedValue(undefined);
    syncMocks.syncNow.mockReset().mockResolvedValue(true);

    useAlertStore.getState().resetAlertState();
    useInboxStore.getState().resetInboxState();
    useAutomationStore.getState().resetAutomationState();
  });

  it("ignores an alert load that completes after the local DB scope changes", async () => {
    const pending = deferred<BlockingAlertRecord[]>();
    coreMocks.listAlerts.mockReturnValueOnce(pending.promise);

    const load = useAlertStore.getState().loadAlerts();
    await vi.waitFor(() => expect(coreMocks.listAlerts).toHaveBeenCalledOnce());
    useAlertStore.setState({ alerts: [alert], activeHardBlock: alert });

    localDbState.scopeId = "scope-b";
    pending.resolve([alert]);
    await load;

    expect(localDbMocks.getLocalDb).toHaveBeenCalledWith("scope-a");
    expect(useAlertStore.getState().alerts).toEqual([]);
    expect(useAlertStore.getState().activeHardBlock).toBeNull();
    expect(useAlertStore.getState().scopeId).toBe("scope-b");
    expect(useAlertStore.getState().loading).toBe(false);
    expect(useAlertStore.getState().error).toBeNull();
  });

  it("resets alert memory and ignores a pending completion after reset", async () => {
    const pending = deferred<BlockingAlertRecord[]>();
    coreMocks.listAlerts.mockReturnValueOnce(pending.promise);

    const load = useAlertStore.getState().loadAlerts();
    await vi.waitFor(() => expect(coreMocks.listAlerts).toHaveBeenCalledOnce());

    useAlertStore.setState({
      alerts: [alert],
      activeHardBlock: alert,
      scopeId: "scope-a",
      statuses: ["COMPLETED"],
      severities: ["HARD_BLOCK"],
      sortBy: "updated_at_ms",
      sortDir: "asc",
      searchQuery: "private search",
      loading: true,
      saving: true,
      error: "old error",
    });
    useAlertStore.getState().resetAlertState();
    pending.resolve([alert]);
    await load;

    const state = useAlertStore.getState();
    expect(state.alerts).toEqual([]);
    expect(state.activeHardBlock).toBeNull();
    expect(state.scopeId).toBeNull();
    expect(state.statuses).toEqual(["ACTIVE", "SNOOZED"]);
    expect(state.severities).toEqual([]);
    expect(state.sortBy).toBe("triggered_at_ms");
    expect(state.sortDir).toBe("desc");
    expect(state.searchQuery).toBe("");
    expect(state.loading).toBe(false);
    expect(state.saving).toBe(false);
    expect(state.error).toBeNull();
  });

  it("does not consider an old alert scope to belong to a new account", () => {
    expect(isBlockingAlertForAccount("scope-a", "scope-a")).toBe(true);
    expect(isBlockingAlertForAccount("scope-a", "scope-b")).toBe(false);
    expect(isBlockingAlertForAccount(null, "scope-b")).toBe(false);
  });

  it("ignores an inbox load that completes after the local DB scope changes", async () => {
    const pending = deferred<UniversalInboxItemRecord[]>();
    coreMocks.listInbox.mockReturnValueOnce(pending.promise);

    const load = useInboxStore.getState().loadInbox();
    await vi.waitFor(() => expect(coreMocks.listInbox).toHaveBeenCalledOnce());

    localDbState.scopeId = "scope-b";
    pending.resolve([inboxItem]);
    await load;

    expect(localDbMocks.getLocalDb).toHaveBeenCalledWith("scope-a");
    expect(useInboxStore.getState().items).toEqual([]);
    expect(useInboxStore.getState().counts).toEqual({
      pending: 0,
      triaged: 0,
      archived: 0,
      total: 0,
    });
    expect(useInboxStore.getState().scopeId).toBe("scope-b");
    expect(useInboxStore.getState().loading).toBe(false);
  });

  it("resets all in-memory inbox state", () => {
    useInboxStore.setState({
      scopeId: "scope-a",
      items: [inboxItem],
      counts: { pending: 1, triaged: 0, archived: 0, total: 1 },
      statuses: ["ARCHIVED"],
      contentTypes: ["LINK"],
      sortBy: "created_at_ms",
      sortDir: "asc",
      searchQuery: "private search",
      loading: true,
      saving: true,
      error: "old error",
    });

    useInboxStore.getState().resetInboxState();

    const state = useInboxStore.getState();
    expect(state.scopeId).toBeNull();
    expect(state.items).toEqual([]);
    expect(state.counts).toEqual({ pending: 0, triaged: 0, archived: 0, total: 0 });
    expect(state.statuses).toEqual(["PENDING"]);
    expect(state.contentTypes).toEqual([]);
    expect(state.sortBy).toBe("updated_at_ms");
    expect(state.sortDir).toBe("desc");
    expect(state.searchQuery).toBe("");
    expect(state.loading).toBe(false);
    expect(state.saving).toBe(false);
    expect(state.error).toBeNull();
  });

  it("ignores an automation load that completes after the local DB scope changes", async () => {
    const pending = deferred<AutomationRuleRecord[]>();
    coreMocks.listRules.mockReturnValueOnce(pending.promise);

    const load = useAutomationStore.getState().loadAutomations();
    await vi.waitFor(() => expect(coreMocks.listRules).toHaveBeenCalledOnce());

    localDbState.scopeId = "scope-b";
    pending.resolve([automationRule]);
    await load;

    expect(localDbMocks.getLocalDb).toHaveBeenCalledWith("scope-a");
    expect(useAutomationStore.getState().rules).toEqual([]);
    expect(useAutomationStore.getState().runs).toEqual([]);
    expect(useAutomationStore.getState().scopeId).toBe("scope-b");
    expect(useAutomationStore.getState().loading).toBe(false);
  });

  it("resets all in-memory automation state", () => {
    useAutomationStore.setState({
      scopeId: "scope-a",
      rules: [automationRule],
      runs: [automationRun],
      enabledFilter: ["ENABLED"],
      triggerFilter: ["inbox.item_captured"],
      sortBy: "created_at_ms",
      sortDir: "asc",
      searchQuery: "private search",
      loading: true,
      saving: true,
      error: "old error",
    });

    useAutomationStore.getState().resetAutomationState();

    const state = useAutomationStore.getState();
    expect(state.scopeId).toBeNull();
    expect(state.rules).toEqual([]);
    expect(state.runs).toEqual([]);
    expect(state.enabledFilter).toEqual([]);
    expect(state.triggerFilter).toEqual([]);
    expect(state.sortBy).toBe("updated_at_ms");
    expect(state.sortDir).toBe("desc");
    expect(state.searchQuery).toBe("");
    expect(state.loading).toBe(false);
    expect(state.saving).toBe(false);
    expect(state.error).toBeNull();
  });
});
