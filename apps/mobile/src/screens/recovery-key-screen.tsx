import { useState } from "react";
import { Pressable, StyleSheet, Text, View } from "react-native";
import { SpringScale } from "../components/motion";
import { Button, Card, NavHeader, Screen, SectionLabel } from "../components/primitives";
import { copySensitiveToClipboard } from "../lib/clipboard";
import { useAuthStore } from "../state/auth-store";
import { BW, MONO_FONT } from "../theme/bw";

export function RecoveryKeyScreen() {
  const { recoveryWords, backupCodes, finishRecoveryKeyAck } = useAuthStore();
  const [copied, setCopied] = useState(false);
  const [acknowledged, setAcknowledged] = useState(false);

  return (
    <Screen
      header={
        <NavHeader
          title="Recovery & Backup"
          right={<Text style={styles.stepText}>Step 3 of 4</Text>}
        />
      }
      footer={<Button label="Continue" disabled={!acknowledged} onPress={finishRecoveryKeyAck} />}
    >
      <View style={styles.intro}>
        <Text style={styles.heading}>Save your recovery codes</Text>
        <Text style={styles.sub}>
          Store these offline. Use your backup codes if you lose your authenticator, or your 24-word
          key for account recovery.
        </Text>
      </View>

      <SectionLabel label="8 Single-Use Backup Codes" />
      <Card>
        <View style={styles.grid}>
          {backupCodes.map((b) => (
            <View key={b.code} style={styles.codeCell}>
              <Text style={styles.codeText}>{b.code}</Text>
            </View>
          ))}
        </View>
      </Card>

      <SectionLabel label="24-Word Recovery Key" />
      <Card>
        <View style={styles.grid}>
          {recoveryWords.map((word, index) => (
            <View key={`${index}-${word}`} style={styles.wordCell}>
              <Text style={styles.wordNum}>{String(index + 1).padStart(2, "0")}</Text>
              <Text style={styles.wordText}>{word}</Text>
            </View>
          ))}
        </View>
        <Button
          label={copied ? "Copied to Clipboard" : "Copy Recovery Key & Codes"}
          variant="secondary"
          onPress={() => {
            const payload = [
              `Recovery Key: ${recoveryWords.join(" ")}`,
              `Backup Codes: ${backupCodes.map((b) => b.code).join(", ")}`,
            ].join("\n");
            void copySensitiveToClipboard(payload);
            setCopied(true);
          }}
        />
      </Card>

      <Pressable onPress={() => setAcknowledged((v) => !v)} style={styles.checkRow}>
        <View style={[styles.checkbox, acknowledged && styles.checkboxChecked]}>
          {acknowledged ? (
            <SpringScale initialScale={0.5}>
              <Text style={styles.checkMark}>✓</Text>
            </SpringScale>
          ) : null}
        </View>
        <Text style={styles.checkLabel}>
          I have saved my recovery key and backup codes in a safe, offline place.
        </Text>
      </Pressable>
    </Screen>
  );
}

const styles = StyleSheet.create({
  stepText: { color: BW.fgMuted, fontSize: 12.5, fontWeight: "500" },
  intro: { gap: 4 },
  heading: { color: BW.fg, fontSize: 24, fontWeight: "700", letterSpacing: -0.5 },
  sub: { color: BW.fgMuted, fontSize: 14, lineHeight: 20 },
  grid: {
    flexDirection: "row",
    flexWrap: "wrap",
    justifyContent: "space-between",
    gap: 8,
  },
  codeCell: {
    width: "48.5%",
    paddingVertical: 9,
    borderRadius: 10,
    backgroundColor: BW.surfaceAlt,
    alignItems: "center",
  },
  codeText: { color: BW.fg, fontSize: 13.5, fontFamily: MONO_FONT, fontWeight: "600" },
  wordCell: {
    width: "48.5%",
    flexDirection: "row",
    alignItems: "center",
    gap: 10,
    paddingVertical: 9,
    paddingHorizontal: 12,
    borderRadius: 10,
    backgroundColor: BW.surfaceAlt,
  },
  wordNum: { color: BW.fgSubtle, fontSize: 11.5, fontFamily: MONO_FONT, width: 20 },
  wordText: { color: BW.fg, fontSize: 14, fontFamily: MONO_FONT, fontWeight: "600" },
  checkRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: 12,
    padding: 14,
    borderRadius: 14,
    borderWidth: 1,
    borderColor: BW.border,
    backgroundColor: BW.surface,
  },
  checkbox: {
    width: 22,
    height: 22,
    borderRadius: 6,
    borderWidth: 1.5,
    borderColor: BW.borderStrong,
    alignItems: "center",
    justifyContent: "center",
  },
  checkboxChecked: {
    backgroundColor: BW.invertedBg,
    borderColor: BW.invertedBg,
  },
  checkMark: { color: BW.invertedFg, fontSize: 13, fontWeight: "800" },
  checkLabel: { flex: 1, color: BW.fg, fontSize: 13.5, lineHeight: 19, fontWeight: "500" },
});
