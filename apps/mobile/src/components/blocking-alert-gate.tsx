import { Ionicons } from "@expo/vector-icons";
import { EMERGENCY_OVERRIDE_PHRASE } from "@spine/core";
import { useEffect, useMemo, useState } from "react";
import { Modal, Text as RNText, ScrollView, StyleSheet, View } from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import { createAccountScopeId } from "../lib/account-scope";
import { type EnforcementStatus, getEnforcementBridge } from "../lib/enforcement";
import { isBlockingAlertForAccount, useAlertStore } from "../state/alert-store";
import { useAuthStore } from "../state/auth-store";
import { BW } from "../theme/bw";
import { Badge, Button, Card, Input, Text } from "./ui";

export function BlockingAlertGate() {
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
  const [phrase, setPhrase] = useState("");
  const [reason, setReason] = useState("");
  const [activeAction, setActiveAction] = useState<"complete" | "snooze" | "override" | null>(null);
  const [enforcement, setEnforcement] = useState<EnforcementStatus | null>(null);
  const accountScopeId = useMemo(
    () => (user ? createAccountScopeId({ serverUrl, userId: user.id }) : null),
    [serverUrl, user],
  );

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

  async function handleComplete() {
    if (!activeHardBlock) return;
    clearError();
    setActiveAction("complete");
    try {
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

  async function handleOverride() {
    if (!activeHardBlock) return;
    clearError();
    setActiveAction("override");
    try {
      const ok = await overrideAlert(activeHardBlock.id, phrase, reason);
      if (ok) {
        setPhrase("");
        setReason("");
        setShowOverride(false);
      }
    } finally {
      setActiveAction(null);
    }
  }

  return (
    <Modal visible={visible} animationType="fade" onRequestClose={() => {}}>
      <SafeAreaView style={styles.safe}>
        <ScrollView contentContainerStyle={styles.container}>
          <View style={styles.header}>
            <View style={styles.shieldBox}>
              <Ionicons name="shield-outline" size={26} color={BW.invertedFg} />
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
              This gate cannot be dismissed until you complete the action or use a capped snooze.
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
              label={activeAction === "complete" ? "Completing..." : "Complete Action"}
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
          </View>

          {showOverride ? (
            <Card>
              <Text variant="subtitle">High-Friction Emergency Override</Text>
              <Text variant="muted">
                Type "{EMERGENCY_OVERRIDE_PHRASE}" and provide a reason (10+ characters).
              </Text>
              <Input
                label="Confirmation Phrase"
                value={phrase}
                onChangeText={setPhrase}
                placeholder={EMERGENCY_OVERRIDE_PHRASE}
                autoCapitalize="characters"
              />
              <Input
                label="Reason"
                value={reason}
                onChangeText={setReason}
                placeholder="Why must you bypass this block?"
                multiline
              />
              <Button
                label={activeAction === "override" ? "Overriding..." : "Confirm Emergency Override"}
                variant="outline"
                loading={activeAction === "override"}
                disabled={saving}
                onPress={() => void handleOverride()}
              />
            </Card>
          ) : null}
        </ScrollView>
      </SafeAreaView>
    </Modal>
  );
}

const styles = StyleSheet.create({
  safe: { flex: 1, backgroundColor: BW.bg },
  container: { padding: 24, gap: 18, flexGrow: 1, justifyContent: "center" },
  header: { flexDirection: "row", alignItems: "center", justifyContent: "space-between" },
  shieldBox: {
    width: 48,
    height: 48,
    borderRadius: 14,
    backgroundColor: BW.invertedBg,
    alignItems: "center",
    justifyContent: "center",
  },
  titleBlock: { gap: 8 },
  actionCode: {
    fontFamily: "Courier",
    fontSize: 13,
    fontWeight: "700",
    color: BW.fg,
  },
  actions: { gap: 10 },
  errorBanner: {
    borderWidth: 1,
    borderColor: BW.danger,
    backgroundColor: BW.dangerSurface,
    borderRadius: 10,
    padding: 12,
  },
  errorText: { fontSize: 13, color: BW.danger, fontWeight: "500" },
});
