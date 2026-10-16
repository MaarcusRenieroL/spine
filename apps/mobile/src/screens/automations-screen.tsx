import { Ionicons } from "@expo/vector-icons";
import type { AlertSortField, AutomationSortField } from "@spine/core";
import type {
  AutomationConditionOp,
  AutomationTriggerEvent,
  BlockingAlertSeverity,
  BlockingAlertStatus,
} from "@spine/types";
import { useRouter } from "expo-router";
import { useEffect, useState } from "react";
import {
  Modal,
  Pressable,
  Text as RNText,
  ScrollView,
  StyleSheet,
  Switch,
  View,
} from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import { DataToolbar } from "../components/data-toolbar";
import { ModuleSwitcherModal } from "../components/module-switcher";
import {
  ListGroup,
  ListRow,
  NavHeader,
  Screen,
  SectionLabel,
  SegmentedControl,
} from "../components/primitives";
import { Badge, Button, Card, Input, Select, type SelectOption, Text } from "../components/ui";
import type { FacetGroup } from "../lib/table-filter";
import { useAlertStore } from "../state/alert-store";
import { type EnabledFacetValue, useAutomationStore } from "../state/automation-store";
import { BW } from "../theme/bw";

const TRIGGER_OPTIONS: readonly { value: AutomationTriggerEvent; label: string }[] = [
  { value: "inbox.item_captured", label: "Inbox Captured" },
  { value: "inbox.item_triaged", label: "Inbox Triaged" },
  { value: "task.completed", label: "Task Completed" },
  { value: "ledger.tx_created", label: "Finance Transaction" },
  { value: "budget.threshold_reached", label: "Budget Threshold" },
  { value: "habit.cutoff_missed", label: "Habit Cutoff Missed" },
  { value: "vault.item_expiring", label: "Vault Expiring" },
  { value: "job.stage_changed", label: "Job Stage Changed" },
  { value: "email.reply_overdue", label: "Email Reply Overdue" },
];

const CONDITION_OP_OPTIONS: readonly SelectOption<AutomationConditionOp>[] = [
  { value: "contains", label: "Text contains" },
  { value: "eq", label: "Equals" },
  { value: "neq", label: "Does not equal" },
  { value: "exists", label: "Exists (non-empty)" },
];

const ACTION_TYPE_OPTIONS: readonly SelectOption<
  "capture_inbox" | "fire_blocking_alert" | "log_event"
>[] = [
  { value: "capture_inbox", label: "Capture to Inbox" },
  { value: "fire_blocking_alert", label: "Fire Blocking Alert" },
  { value: "log_event", label: "Log Audit Event" },
];

export function AutomationsScreen() {
  const router = useRouter();
  const {
    rules,
    runs,
    enabledFilter,
    triggerFilter,
    sortBy,
    sortDir,
    searchQuery,
    saving,
    error,
    loadAutomations,
    toggleEnabledFilter,
    toggleTriggerFilter,
    setSort,
    setSearchQuery,
    resetFilters,
    createRule,
    toggleRule,
    deleteRule,
    testRunRule,
    clearError,
  } = useAutomationStore();

  const {
    alerts,
    statuses: alertStatuses,
    severities: alertSeverities,
    sortBy: alertSortBy,
    sortDir: alertSortDir,
    searchQuery: alertSearch,
    loadAlerts,
    toggleStatus: toggleAlertStatus,
    toggleSeverity: toggleAlertSeverity,
    setSort: setAlertSort,
    setSearchQuery: setAlertSearch,
    resetFilters: resetAlertFilters,
    createAlert,
    completeAlert,
    snoozeAlert,
  } = useAlertStore();

  const [tab, setTab] = useState<"rules" | "alerts">("rules");
  const [switcherOpen, setSwitcherOpen] = useState(false);
  const [createOpen, setCreateOpen] = useState(false);
  const [name, setName] = useState("");
  const [triggerEvent, setTriggerEvent] = useState<AutomationTriggerEvent>("inbox.item_captured");
  const [conditionOp, setConditionOp] = useState<AutomationConditionOp>("contains");
  const [containsText, setContainsText] = useState("");
  const [actionType, setActionType] = useState<
    "capture_inbox" | "log_event" | "fire_blocking_alert"
  >("capture_inbox");
  const [actionMessage, setActionMessage] = useState("");
  const [formError, setFormError] = useState<string | null>(null);

  useEffect(() => {
    void loadAutomations();
    void loadAlerts();
  }, [loadAutomations, loadAlerts]);

  const ruleFacets: FacetGroup[] = [
    {
      id: "status",
      label: "Status",
      selected: enabledFilter,
      options: [
        { value: "ENABLED", label: "Enabled" },
        { value: "PAUSED", label: "Paused" },
      ],
    },
    {
      id: "trigger",
      label: "Trigger",
      selected: triggerFilter,
      options: TRIGGER_OPTIONS.map((t) => ({ value: t.value, label: t.label })),
    },
  ];

  const alertFacets: FacetGroup[] = [
    {
      id: "status",
      label: "Status",
      selected: alertStatuses,
      options: [
        { value: "ACTIVE", label: "Active" },
        { value: "SNOOZED", label: "Snoozed" },
        { value: "COMPLETED", label: "Completed" },
        { value: "OVERRIDDEN", label: "Overridden" },
      ],
    },
    {
      id: "severity",
      label: "Severity",
      selected: alertSeverities,
      options: [
        { value: "HARD_BLOCK", label: "Hard Block" },
        { value: "SOFT_NUDGE", label: "Soft Nudge" },
      ],
    },
  ];

  function handleToggleRuleFacet(groupId: string, value: string) {
    if (groupId === "status") {
      void toggleEnabledFilter(value as EnabledFacetValue);
    } else if (groupId === "trigger") {
      void toggleTriggerFilter(value as AutomationTriggerEvent);
    }
  }

  function handleToggleAlertFacet(groupId: string, value: string) {
    if (groupId === "status") {
      void toggleAlertStatus(value as BlockingAlertStatus);
    } else if (groupId === "severity") {
      void toggleAlertSeverity(value as BlockingAlertSeverity);
    }
  }

  async function handleCreate() {
    clearError();
    if (!name.trim()) {
      setFormError("Enter a rule name");
      return;
    }
    if (!actionMessage.trim()) {
      setFormError("Enter the action text or message");
      return;
    }
    setFormError(null);
    const created = await createRule({
      name: name.trim(),
      trigger_event: triggerEvent,
      condition:
        conditionOp === "exists"
          ? { mode: "all", clauses: [{ field: "raw_text", op: "exists" }] }
          : containsText.trim()
            ? {
                mode: "all",
                clauses: [{ field: "raw_text", op: conditionOp, value: containsText.trim() }],
              }
            : { mode: "all", clauses: [] },
      action:
        actionType === "capture_inbox"
          ? { type: "capture_inbox", raw_text: actionMessage.trim() }
          : actionType === "fire_blocking_alert"
            ? {
                type: "fire_blocking_alert",
                title: name.trim(),
                message: actionMessage.trim(),
                severity: "HARD_BLOCK",
                required_action_type: "acknowledge_rule_alert",
                max_snoozes: 2,
              }
            : { type: "log_event", message: actionMessage.trim() },
    });
    if (created) {
      setName("");
      setContainsText("");
      setActionMessage("");
      setCreateOpen(false);
    }
  }

  return (
    <Screen>
      <NavHeader
        title="Automations & Alerts"
        onBack={() => router.back()}
        right={
          <View style={styles.headerRight}>
            {tab === "rules" ? (
              <Button label="+ Rule" size="sm" onPress={() => setCreateOpen(true)} />
            ) : null}
            <Pressable
              onPress={() => setSwitcherOpen(true)}
              accessibilityLabel="Switch module"
              hitSlop={8}
              style={styles.switcherBtn}
            >
              <Ionicons name="grid-outline" size={18} color={BW.fg} />
            </Pressable>
          </View>
        }
      />

      <SegmentedControl<"rules" | "alerts">
        value={tab}
        onChange={setTab}
        options={[
          { value: "rules", label: `Rules (${rules.length})` },
          { value: "alerts", label: `Alerts (${alerts.length})` },
        ]}
      />

      {error ? (
        <View style={styles.errorBanner}>
          <RNText style={styles.errorText}>{error}</RNText>
        </View>
      ) : null}

      {tab === "rules" ? (
        <>
          <DataToolbar<AutomationSortField>
            searchQuery={searchQuery}
            onSearchChange={(q) => void setSearchQuery(q)}
            searchPlaceholder="Search rules..."
            facets={ruleFacets}
            onToggleFacet={handleToggleRuleFacet}
            sortField={sortBy}
            sortDir={sortDir}
            sortOptions={[
              { field: "updated_at_ms", label: "Updated" },
              { field: "created_at_ms", label: "Created" },
            ]}
            onSortChange={(field, dir) => void setSort(field, dir)}
            onResetAll={() => void resetFilters()}
          />

          <SectionLabel label={`${rules.length} Rule${rules.length === 1 ? "" : "s"}`} />

          {rules.length === 0 ? (
            <Card>
              <Text variant="subtitle">No automation rules yet</Text>
              <Text variant="muted">
                Create offline Trigger → Condition → Action rules that run automatically on-device.
              </Text>
              <Button label="Create First Rule" onPress={() => setCreateOpen(true)} />
            </Card>
          ) : (
            <View style={styles.listStack}>
              {rules.map((rule) => (
                <Card key={rule.id}>
                  <View style={styles.rowBetween}>
                    <View style={styles.ruleHeaderText}>
                      <Text variant="subtitle">{rule.name}</Text>
                      <Badge label={rule.trigger_event} />
                    </View>
                    <Switch
                      value={rule.is_enabled}
                      onValueChange={(val) => void toggleRule(rule.id, val)}
                      trackColor={{ false: BW.borderStrong, true: BW.invertedBg }}
                      thumbColor={BW.surface}
                    />
                  </View>

                  <View style={styles.actionsRow}>
                    <Pressable
                      onPress={() => void testRunRule(rule)}
                      style={({ pressed }) => [styles.actionBtn, pressed && styles.pressed]}
                    >
                      <RNText style={styles.actionText}>Test Run</RNText>
                    </Pressable>
                    <Pressable
                      onPress={() => void deleteRule(rule.id)}
                      style={({ pressed }) => [styles.actionBtn, pressed && styles.pressed]}
                    >
                      <RNText style={styles.deleteText}>Delete</RNText>
                    </Pressable>
                  </View>
                </Card>
              ))}
            </View>
          )}

          <SectionLabel label="Recent Runs" />
          {runs.length === 0 ? (
            <Card>
              <Text variant="muted">No rule executions recorded yet.</Text>
            </Card>
          ) : (
            <ListGroup>
              {runs.slice(0, 10).map((run, idx) => (
                <ListRow
                  key={run.id}
                  label={run.trigger_event}
                  subtitle={new Date(run.executed_at_ms).toLocaleTimeString()}
                  value={run.status}
                  mono
                  isLast={idx === Math.min(runs.length, 10) - 1}
                />
              ))}
            </ListGroup>
          )}
        </>
      ) : (
        <>
          <DataToolbar<AlertSortField>
            searchQuery={alertSearch}
            onSearchChange={(q) => void setAlertSearch(q)}
            searchPlaceholder="Search alerts..."
            facets={alertFacets}
            onToggleFacet={handleToggleAlertFacet}
            sortField={alertSortBy}
            sortDir={alertSortDir}
            sortOptions={[
              { field: "triggered_at_ms", label: "Triggered" },
              { field: "updated_at_ms", label: "Updated" },
            ]}
            onSortChange={(field, dir) => void setAlertSort(field, dir)}
            onResetAll={() => void resetAlertFilters()}
          />

          <View style={styles.testAlertRow}>
            <View style={styles.testAlertCol}>
              <Button
                label="Test Hard Block"
                size="sm"
                onPress={() =>
                  void createAlert({
                    title: "Action Required",
                    message: "Complete this enforced check-in to unlock Spine.",
                    severity: "HARD_BLOCK",
                    required_action_type: "manual_check_in",
                    max_snoozes: 1,
                  })
                }
              />
            </View>
            <View style={styles.testAlertCol}>
              <Button
                label="Test Soft Nudge"
                variant="outline"
                size="sm"
                onPress={() =>
                  void createAlert({
                    title: "Hydration Reminder",
                    message: "Log +250 ml water.",
                    severity: "SOFT_NUDGE",
                    required_action_type: "log_water",
                  })
                }
              />
            </View>
          </View>

          <SectionLabel label={`${alerts.length} Alert${alerts.length === 1 ? "" : "s"}`} />
          {alerts.length === 0 ? (
            <Card>
              <Text variant="muted">No matching alerts.</Text>
            </Card>
          ) : (
            <View style={styles.listStack}>
              {alerts.map((alert) => (
                <Card key={alert.id}>
                  <View style={styles.rowBetween}>
                    <Badge
                      label={alert.severity === "HARD_BLOCK" ? "HARD BLOCK" : "SOFT NUDGE"}
                      inverted={alert.severity === "HARD_BLOCK"}
                    />
                    <Badge label={alert.status} />
                  </View>
                  <Text variant="subtitle">{alert.title}</Text>
                  <Text variant="muted">{alert.message}</Text>
                  {alert.status === "ACTIVE" ? (
                    <View style={styles.actionsRow}>
                      <Pressable
                        onPress={() => void completeAlert(alert.id)}
                        style={({ pressed }) => [
                          styles.actionBtn,
                          styles.actionBtnPrimary,
                          pressed && styles.pressed,
                        ]}
                      >
                        <RNText style={styles.actionBtnPrimaryText}>Complete</RNText>
                      </Pressable>
                      {alert.snooze_count < alert.max_snoozes ? (
                        <Pressable
                          onPress={() => void snoozeAlert(alert.id, 10)}
                          style={({ pressed }) => [styles.actionBtn, pressed && styles.pressed]}
                        >
                          <RNText style={styles.actionText}>Snooze 10m</RNText>
                        </Pressable>
                      ) : null}
                    </View>
                  ) : null}
                </Card>
              ))}
            </View>
          )}
        </>
      )}

      <Modal visible={createOpen} animationType="slide" presentationStyle="pageSheet">
        <SafeAreaView style={styles.modalSafe}>
          <NavHeader
            title="New Automation Rule"
            right={
              <Button
                label="Cancel"
                variant="ghost"
                size="sm"
                onPress={() => setCreateOpen(false)}
              />
            }
          />
          <ScrollView contentContainerStyle={styles.modalBody}>
            <Card>
              <Input
                label="Rule Name"
                value={name}
                onChangeText={setName}
                placeholder="e.g., Follow up on urgent captures"
                autoCapitalize="sentences"
              />

              <Select<AutomationTriggerEvent>
                label="Trigger Event"
                value={triggerEvent}
                options={TRIGGER_OPTIONS}
                onChange={setTriggerEvent}
              />

              <Select<AutomationConditionOp>
                label="Condition (optional)"
                value={conditionOp}
                options={CONDITION_OP_OPTIONS}
                onChange={setConditionOp}
              />

              {conditionOp !== "exists" ? (
                <Input
                  label="Condition Value (optional)"
                  value={containsText}
                  onChangeText={setContainsText}
                  placeholder="e.g., urgent"
                />
              ) : null}

              <Select<"capture_inbox" | "fire_blocking_alert" | "log_event">
                label="Action"
                value={actionType}
                options={ACTION_TYPE_OPTIONS}
                onChange={setActionType}
              />

              <Input
                label={
                  actionType === "capture_inbox"
                    ? "Follow-up Text"
                    : actionType === "fire_blocking_alert"
                      ? "Blocking Alert Message"
                      : "Audit Message"
                }
                value={actionMessage}
                onChangeText={setActionMessage}
                placeholder="e.g., Review urgent follow-up"
                autoCapitalize="sentences"
              />

              {formError ? (
                <View style={styles.errorBanner}>
                  <RNText style={styles.errorText}>{formError}</RNText>
                </View>
              ) : null}

              <Button
                label={saving ? "Saving..." : "Save Rule"}
                loading={saving}
                onPress={() => void handleCreate()}
              />
            </Card>
          </ScrollView>
        </SafeAreaView>
      </Modal>
      <ModuleSwitcherModal visible={switcherOpen} onClose={() => setSwitcherOpen(false)} />
    </Screen>
  );
}

const styles = StyleSheet.create({
  listStack: { gap: 10 },
  rowBetween: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    gap: 10,
  },
  ruleHeaderText: { flex: 1, gap: 6, alignItems: "flex-start" },
  actionsRow: { flexDirection: "row", alignItems: "center", gap: 8 },
  actionBtn: {
    paddingHorizontal: 12,
    paddingVertical: 7,
    borderRadius: 8,
    borderWidth: 1,
    borderColor: BW.border,
    backgroundColor: BW.surface,
  },
  actionBtnPrimary: {
    backgroundColor: BW.invertedBg,
    borderColor: BW.invertedBg,
  },
  actionBtnPrimaryText: { fontSize: 12, fontWeight: "600", color: BW.invertedFg },
  actionText: { fontSize: 12, fontWeight: "600", color: BW.fg },
  deleteText: { fontSize: 12, fontWeight: "600", color: BW.danger },
  pressed: { opacity: 0.7 },
  errorBanner: {
    borderWidth: 1,
    borderColor: BW.danger,
    backgroundColor: BW.dangerSurface,
    borderRadius: 10,
    padding: 10,
  },
  errorText: { fontSize: 13, color: BW.danger, fontWeight: "500" },
  testAlertRow: { flexDirection: "row", gap: 10 },
  testAlertCol: { flex: 1 },
  modalSafe: { flex: 1, backgroundColor: BW.bg },
  modalBody: { padding: 20, gap: 14 },
  headerRight: { flexDirection: "row", alignItems: "center", gap: 8 },
  switcherBtn: {
    width: 34,
    height: 34,
    borderRadius: 9,
    borderWidth: 1,
    borderColor: BW.border,
    backgroundColor: BW.surface,
    alignItems: "center",
    justifyContent: "center",
  },
});
