import { Ionicons } from "@expo/vector-icons";
import { EMERGENCY_OVERRIDE_PHRASE } from "@spine/core";
import { useState } from "react";
import { Modal, Text as RNText, ScrollView, StyleSheet, View } from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import { useAlertStore } from "../state/alert-store";
import { useAuthStore } from "../state/auth-store";
import { BW } from "../theme/bw";
import { Badge, Button, Card, Input, Text } from "./ui";

export function BlockingAlertGate() {
  const user = useAuthStore((s) => s.user);
  const route = useAuthStore((s) => s.route);
  const { activeHardBlock, saving, error, snoozeAlert, completeAlert, overrideAlert, clearError } =
    useAlertStore();

  const [showOverride, setShowOverride] = useState(false);
  const [phrase, setPhrase] = useState("");
  const [reason, setReason] = useState("");

  const isAuthenticated = Boolean(user) && route !== "biometric_lock";
  const visible = Boolean(activeHardBlock && isAuthenticated);

  if (!activeHardBlock || !visible) {
    return null;
  }

  const snoozesRemaining = Math.max(0, activeHardBlock.max_snoozes - activeHardBlock.snooze_count);

  async function handleOverride() {
    if (!activeHardBlock) return;
    const ok = await overrideAlert(activeHardBlock.id, phrase, reason);
    if (ok) {
      setPhrase("");
      setReason("");
      setShowOverride(false);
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
          </Card>

          {error ? (
            <View style={styles.errorBanner}>
              <RNText style={styles.errorText}>{error}</RNText>
            </View>
          ) : null}

          <View style={styles.actions}>
            <Button
              label={saving ? "Completing..." : "Complete Action"}
              disabled={saving}
              onPress={() => {
                clearError();
                void completeAlert(activeHardBlock.id);
              }}
            />
            <Button
              label={
                snoozesRemaining > 0
                  ? `Snooze 10m (${snoozesRemaining} left)`
                  : "Snooze Limit Reached"
              }
              variant="outline"
              disabled={saving || snoozesRemaining <= 0}
              onPress={() => {
                clearError();
                void snoozeAlert(activeHardBlock.id, 10);
              }}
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
                label={saving ? "Overriding..." : "Confirm Emergency Override"}
                variant="outline"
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
