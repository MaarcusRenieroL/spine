import { Ionicons } from "@expo/vector-icons";
import { zodResolver } from "@hookform/resolvers/zod";
import {
  EMERGENCY_OVERRIDE_PHRASE,
  HYDRATION_ACTION_TYPE,
  HabitService,
  toDateString,
} from "@spine/core";
import { useEffect, useMemo, useState } from "react";
import { Controller, useForm } from "react-hook-form";
import {
  KeyboardAvoidingView,
  Modal,
  Platform,
  Text as RNText,
  ScrollView,
  StyleSheet,
  View,
} from "react-native";
import { z } from "zod";
import { createAccountScopeId } from "../lib/account-scope";
import { type EnforcementStatus, getEnforcementBridge } from "../lib/enforcement";
import { getLocalDb } from "../lib/local-db";
import { isBlockingAlertForAccount, useAlertStore } from "../state/alert-store";
import { useAuthStore } from "../state/auth-store";
import { useHabitsStore } from "../state/habits-store";
import { useHealthStore } from "../state/health-store";
import { useTasksStore } from "../state/tasks-store";
import { useThemePalette, useThemedStyles } from "../theme/bw";
import type { ThemePalette } from "../theme/themes";
import { ModalSafeArea } from "./primitives";
import { Badge, Button, Card, Input, Text } from "./ui";

const emergencyOverrideSchema = z.object({
  phrase: z
    .string()
    .trim()
    .refine((val) => val.toUpperCase() === EMERGENCY_OVERRIDE_PHRASE, {
      message: `Type "${EMERGENCY_OVERRIDE_PHRASE}" exactly`,
    }),
  reason: z.string().trim().min(10, "Reason must be at least 10 characters"),
});

type EmergencyOverrideValues = z.infer<typeof emergencyOverrideSchema>;

export function BlockingAlertGate() {
  const palette = useThemePalette();
  const styles = useThemedStyles(createStyles);
  const user = useAuthStore((s) => s.user);
  const serverUrl = useAuthStore((s) => s.serverUrl);
  const locked = useAuthStore((s) => s.locked);
  const onboardingStep = useAuthStore((s) => s.onboardingStep);
  const {
    scopeId,
    activeHardBlock,
    saving,
    error,
    snoozeAlert,
    completeAlert,
    overrideAlert,
    clearError,
  } = useAlertStore();

  const [showOverride, setShowOverride] = useState(false);
  const [activeAction, setActiveAction] = useState<"complete" | "snooze" | "override" | null>(null);
  const [enforcement, setEnforcement] = useState<EnforcementStatus | null>(null);
  const accountScopeId = useMemo(
    () => (user ? createAccountScopeId({ serverUrl, userId: user.id }) : null),
    [serverUrl, user],
  );

  const {
    control,
    handleSubmit,
    reset,
    formState: { errors },
  } = useForm<EmergencyOverrideValues>({
    resolver: zodResolver(emergencyOverrideSchema),
    defaultValues: { phrase: "", reason: "" },
    mode: "onTouched",
  });

  useEffect(() => {
    let cancelled = false;
    void getEnforcementBridge()
      .status()
      .then((status) => {
        if (!cancelled) setEnforcement(status);
      });
    return () => {
      cancelled = true;
    };
  }, []);

  const isAuthenticated = Boolean(user) && !locked && onboardingStep === null;
  const visible = Boolean(
    activeHardBlock && isAuthenticated && isBlockingAlertForAccount(scopeId, accountScopeId),
  );

  if (!activeHardBlock || !visible) {
    return null;
  }

  const snoozesRemaining = Math.max(0, activeHardBlock.max_snoozes - activeHardBlock.snooze_count);
  const isHydrationGate = activeHardBlock.required_action_type === HYDRATION_ACTION_TYPE;
  const canInlineFinish =
    isHydrationGate ||
    (Boolean(activeHardBlock.required_entity_id) &&
      (activeHardBlock.required_entity_type === "task" ||
        activeHardBlock.required_entity_type === "habit" ||
        activeHardBlock.required_entity_type === "habit_checkin"));

  const primaryLabel =
    activeAction === "complete"
      ? "Completing..."
      : isHydrationGate
        ? "Log +250 ml & Unlock"
        : activeHardBlock.required_entity_type === "task"
          ? "Mark Task Done & Unlock"
          : activeHardBlock.required_entity_type === "habit" ||
              activeHardBlock.required_entity_type === "habit_checkin"
            ? "Check Off Habit & Unlock"
            : "Complete Action";

  async function handleComplete() {
    if (!activeHardBlock) return;
    clearError();
    setActiveAction("complete");
    try {
      if (isHydrationGate) {
        await useHealthStore.getState().logHydration(toDateString(), 250);
      } else if (
        activeHardBlock.required_entity_type === "task" &&
        activeHardBlock.required_entity_id
      ) {
        await useTasksStore.getState().setTaskStatus(activeHardBlock.required_entity_id, "DONE");
      } else if (
        (activeHardBlock.required_entity_type === "habit" ||
          activeHardBlock.required_entity_type === "habit_checkin") &&
        activeHardBlock.required_entity_id
      ) {
        if (scopeId) {
          const db = await getLocalDb(scopeId);
          await new HabitService(db).upsertCheckin({
            habit_id: activeHardBlock.required_entity_id,
            checkin_date: toDateString(),
            status: "COMPLETED",
            value: 1,
            source: "MANUAL",
          });
          await useHabitsStore.getState().loadHabits();
        } else {
          await useHabitsStore
            .getState()
            .toggleHabit(activeHardBlock.required_entity_id, toDateString());
        }
      }
      await completeAlert(activeHardBlock.id);
    } finally {
      setActiveAction(null);
    }
  }

  async function handleSnooze() {
    if (!activeHardBlock) return;
    clearError();
    setActiveAction("snooze");
    try {
      await snoozeAlert(activeHardBlock.id, 10);
    } finally {
      setActiveAction(null);
    }
  }

  async function onOverrideSubmit(values: EmergencyOverrideValues) {
    if (!activeHardBlock) return;
    clearError();
    setActiveAction("override");
    try {
      const ok = await overrideAlert(activeHardBlock.id, values.phrase, values.reason);
      if (ok) {
        reset({ phrase: "", reason: "" });
        setShowOverride(false);
      }
    } finally {
      setActiveAction(null);
    }
  }

  return (
    <Modal visible={visible} animationType="fade" onRequestClose={() => {}}>
      <ModalSafeArea style={styles.safe}>
        <KeyboardAvoidingView
          behavior={Platform.OS === "ios" ? "padding" : undefined}
          style={styles.keyboardAvoiding}
          keyboardVerticalOffset={0}
        >
          <ScrollView
            contentContainerStyle={styles.container}
            keyboardShouldPersistTaps="handled"
            showsVerticalScrollIndicator={false}
          >
            <View style={styles.header}>
              <View style={styles.shieldBox}>
                <Ionicons name="shield-outline" size={26} color={palette.invertedFg} />
              </View>
              <Badge label="HARD BLOCK" inverted />
            </View>

            <View style={styles.titleBlock}>
              <Text variant="title">{activeHardBlock.title}</Text>
              <Text variant="muted">{activeHardBlock.message}</Text>
            </View>

            <Card>
              <Text variant="subtitle">Required Action</Text>
              <RNText style={styles.actionCode}>{activeHardBlock.required_action_type}</RNText>
              <Text variant="muted">
                {canInlineFinish
                  ? "Complete the required item directly below or use a capped snooze."
                  : "This gate cannot be dismissed until you complete the action or use a capped snooze."}
              </Text>
              {enforcement ? <Text variant="muted">{enforcement.notice}</Text> : null}
            </Card>

            {error ? (
              <View style={styles.errorBanner}>
                <RNText style={styles.errorText}>{error}</RNText>
              </View>
            ) : null}

            <View style={styles.actions}>
              <Button
                label={primaryLabel}
                loading={activeAction === "complete"}
                disabled={saving}
                onPress={() => void handleComplete()}
              />
              <Button
                label={
                  activeAction === "snooze"
                    ? "Snoozing..."
                    : snoozesRemaining > 0
                      ? `Snooze 10m (${snoozesRemaining} left)`
                      : "Snooze Limit Reached"
                }
                variant="outline"
                loading={activeAction === "snooze"}
                disabled={saving || snoozesRemaining <= 0}
                onPress={() => void handleSnooze()}
              />
              <Button
                label={showOverride ? "Hide Emergency Override" : "Emergency Override"}
                variant="ghost"
                onPress={() => {
                  clearError();
                  setShowOverride((v) => !v);
                }}
              />
              {__DEV__ ? (
                <Button
                  label="Dev: Dismiss Gate"
                  variant="ghost"
                  loading={activeAction === "override"}
                  disabled={saving}
                  onPress={() => {
                    clearError();
                    setActiveAction("override");
                    void overrideAlert(
                      activeHardBlock.id,
                      EMERGENCY_OVERRIDE_PHRASE,
                      "Dev simulator testing bypass",
                    ).finally(() => setActiveAction(null));
                  }}
                />
              ) : null}
            </View>

            {showOverride ? (
              <Card>
                <Text variant="subtitle">High-Friction Emergency Override</Text>
                <Text variant="muted">
                  Type "{EMERGENCY_OVERRIDE_PHRASE}" and provide a reason (10+ characters).
                </Text>
                <Controller
                  control={control}
                  name="phrase"
                  render={({ field }) => (
                    <Input
                      label="Confirmation Phrase"
                      value={field.value}
                      onChangeText={field.onChange}
                      onBlur={field.onBlur}
                      placeholder={EMERGENCY_OVERRIDE_PHRASE}
                      autoCapitalize="characters"
                      error={errors.phrase?.message}
                    />
                  )}
                />
                <Controller
                  control={control}
                  name="reason"
                  render={({ field }) => (
                    <Input
                      label="Reason"
                      value={field.value}
                      onChangeText={field.onChange}
                      onBlur={field.onBlur}
                      placeholder="Why must you bypass this block?"
                      multiline
                      error={errors.reason?.message}
                    />
                  )}
                />
                <Button
                  label={
                    activeAction === "override" ? "Overriding..." : "Confirm Emergency Override"
                  }
                  variant="outline"
                  loading={activeAction === "override"}
                  disabled={saving}
                  onPress={() => void handleSubmit(onOverrideSubmit)()}
                />
              </Card>
            ) : null}
          </ScrollView>
        </KeyboardAvoidingView>
      </ModalSafeArea>
    </Modal>
  );
}

const createStyles = (palette: ThemePalette) =>
  StyleSheet.create({
    safe: { flex: 1, backgroundColor: palette.bg },
    keyboardAvoiding: { flex: 1 },
    container: { padding: 24, gap: 18, flexGrow: 1, justifyContent: "center" },
    header: { flexDirection: "row", alignItems: "center", justifyContent: "space-between" },
    shieldBox: {
      width: 48,
      height: 48,
      borderRadius: 14,
      backgroundColor: palette.invertedBg,
      alignItems: "center",
      justifyContent: "center",
    },
    titleBlock: { gap: 8 },
    actionCode: {
      fontFamily: "Courier",
      fontSize: 13,
      fontWeight: "700",
      color: palette.fg,
    },
    actions: { gap: 10 },
    errorBanner: {
      borderWidth: 1,
      borderColor: palette.danger,
      backgroundColor: palette.dangerSurface,
      borderRadius: 10,
      padding: 12,
    },
    errorText: { fontSize: 13, color: palette.danger, fontWeight: "500" },
  });
