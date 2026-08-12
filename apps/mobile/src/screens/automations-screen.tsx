import type { AutomationSortField } from "@spine/core";
import type { AutomationTriggerEvent } from "@spine/types";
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
import {
  ListGroup,
  ListRow,
  NavHeader,
  Screen,
  SectionLabel,
  SegmentedControl,
} from "../components/primitives";
import { Badge, Button, Card, Input, Text } from "../components/ui";
import type { FacetGroup } from "../lib/table-filter";
import { useAuthStore } from "../state/auth-store";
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

export function AutomationsScreen() {
  const setRoute = useAuthStore((s) => s.setRoute);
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

  const [createOpen, setCreateOpen] = useState(false);
  const [name, setName] = useState("");
  const [triggerEvent, setTriggerEvent] = useState<AutomationTriggerEvent>("inbox.item_captured");
  const [containsText, setContainsText] = useState("");
  const [actionType, setActionType] = useState<"capture_inbox" | "log_event">("capture_inbox");
  const [actionMessage, setActionMessage] = useState("");
  const [formError, setFormError] = useState<string | null>(null);

  useEffect(() => {
    void loadAutomations();
  }, [loadAutomations]);

  const facets: FacetGroup[] = [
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

  function handleToggleFacet(groupId: string, value: string) {
    if (groupId === "status") {
      void toggleEnabledFilter(value as EnabledFacetValue);
    } else if (groupId === "trigger") {
      void toggleTriggerFilter(value as AutomationTriggerEvent);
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
      condition: containsText.trim()
        ? {
            mode: "all",
            clauses: [{ field: "raw_text", op: "contains", value: containsText.trim() }],
          }
        : { mode: "all", clauses: [] },
      action:
        actionType === "capture_inbox"
          ? { type: "capture_inbox", raw_text: actionMessage.trim() }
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
        title="Automations"
        onBack={() => setRoute("authenticated")}
        right={<Button label="+ Rule" size="sm" onPress={() => setCreateOpen(true)} />}
      />

      {error ? (
        <View style={styles.errorBanner}>
          <RNText style={styles.errorText}>{error}</RNText>
        </View>
      ) : null}

      <DataToolbar<AutomationSortField>
        searchQuery={searchQuery}
        onSearchChange={(q) => void setSearchQuery(q)}
        searchPlaceholder="Search rules..."
        facets={facets}
        onToggleFacet={handleToggleFacet}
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

              <SectionLabel label="Trigger Event" />
              <View style={styles.triggerGrid}>
                {TRIGGER_OPTIONS.slice(0, 4).map((opt) => {
                  const selected = triggerEvent === opt.value;
                  return (
                    <Pressable
                      key={opt.value}
                      onPress={() => setTriggerEvent(opt.value)}
                      style={[styles.triggerChip, selected && styles.triggerChipSelected]}
                    >
                      <RNText
                        style={[styles.triggerChipText, selected && styles.triggerChipTextSelected]}
                      >
                        {opt.label}
                      </RNText>
                    </Pressable>
                  );
                })}
              </View>

              <Input
                label="Condition: text contains (optional)"
                value={containsText}
                onChangeText={setContainsText}
                placeholder="e.g., urgent"
              />

              <SectionLabel label="Action" />
              <SegmentedControl<"capture_inbox" | "log_event">
                value={actionType}
                onChange={setActionType}
                options={[
                  { value: "capture_inbox", label: "Capture to Inbox" },
                  { value: "log_event", label: "Log Audit" },
                ]}
              />

              <Input
                label={actionType === "capture_inbox" ? "Follow-up Text" : "Audit Message"}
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
                disabled={saving}
                onPress={() => void handleCreate()}
              />
            </Card>
          </ScrollView>
        </SafeAreaView>
      </Modal>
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
  modalSafe: { flex: 1, backgroundColor: BW.bg },
  modalBody: { padding: 20, gap: 14 },
  triggerGrid: { flexDirection: "row", flexWrap: "wrap", gap: 8 },
  triggerChip: {
    paddingHorizontal: 10,
    paddingVertical: 7,
    borderRadius: 8,
    borderWidth: 1,
    borderColor: BW.border,
    backgroundColor: BW.surface,
  },
  triggerChipSelected: {
    backgroundColor: BW.invertedBg,
    borderColor: BW.invertedBg,
  },
  triggerChipText: { fontSize: 12, fontWeight: "500", color: BW.fg },
  triggerChipTextSelected: { color: BW.invertedFg },
});
