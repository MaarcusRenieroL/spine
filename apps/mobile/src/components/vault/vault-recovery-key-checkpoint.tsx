import { useState } from "react";
import { Text as RNText, StyleSheet, View } from "react-native";
import { copySensitiveToClipboard } from "../../lib/clipboard";
import { useVaultKeyStore } from "../../state/vault-key-store";
import { useThemedStyles } from "../../theme/bw";
import type { ThemePalette } from "../../theme/themes";
import { Badge, Button, Card, Text } from "../ui";

export function VaultRecoveryKeyCheckpoint() {
  const styles = useThemedStyles(createStyles);
  const pendingRecoveryWords = useVaultKeyStore((state) => state.pendingRecoveryWords);
  const clipboardClearSec = useVaultKeyStore((state) => state.clipboardClearSec);
  const acknowledgeRecoveryKey = useVaultKeyStore((state) => state.acknowledgeRecoveryKey);
  const [copied, setCopied] = useState(false);

  if (pendingRecoveryWords.length === 0) return null;

  return (
    <Card>
      <View style={styles.header}>
        <Text variant="subtitle">Save Your Vault Recovery Key</Text>
        <Badge label="Required" inverted />
      </View>
      <Text variant="muted">
        These 24 words are the only way to recover your encrypted Vault if you forget your Master
        Password. They are not stored by the server. Save them offline before continuing.
      </Text>
      <View style={styles.wordsGrid}>
        {pendingRecoveryWords.map((word, index) => (
          <View key={`${index}:${word}`} style={styles.wordPill}>
            <RNText style={styles.wordIndex}>{index + 1}</RNText>
            <RNText style={styles.word}>{word}</RNText>
          </View>
        ))}
      </View>
      <Button
        label={copied ? `Copied (auto-clears in ${clipboardClearSec}s)` : "Copy 24-Word Key"}
        variant="outline"
        onPress={() => {
          void copySensitiveToClipboard(pendingRecoveryWords.join(" "));
          setCopied(true);
        }}
      />
      <Button label="I Saved These Words Offline" onPress={() => void acknowledgeRecoveryKey()} />
    </Card>
  );
}

const createStyles = (palette: ThemePalette) =>
  StyleSheet.create({
    header: {
      flexDirection: "row",
      alignItems: "center",
      justifyContent: "space-between",
      gap: 8,
    },
    wordsGrid: {
      flexDirection: "row",
      flexWrap: "wrap",
      gap: 6,
    },
    wordPill: {
      flexDirection: "row",
      alignItems: "center",
      gap: 4,
      paddingHorizontal: 8,
      paddingVertical: 5,
      borderRadius: 6,
      backgroundColor: palette.surfaceAlt,
    },
    wordIndex: {
      fontSize: 10,
      color: palette.fgMuted,
      minWidth: 14,
    },
    word: {
      fontSize: 13,
      fontWeight: "600",
      color: palette.fg,
    },
  });
