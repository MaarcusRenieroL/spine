import { Ionicons } from "@expo/vector-icons";
import { useState } from "react";
import {
  Modal,
  Pressable,
  Text as RNText,
  ScrollView,
  StyleSheet,
  TextInput,
  View,
} from "react-native";
import { extractPlainExcerpt } from "../../lib/knowledge-markdown";
import type { KnowledgeNoteVersion } from "../../state/knowledge-store";
import { TABULAR_NUMS, useThemePalette, useThemedStyles } from "../../theme/bw";
import type { ThemePalette } from "../../theme/themes";
import { ModalSafeArea, SectionLabel } from "../primitives";
import { Button, Card, Text } from "../ui";

function formatTimestamp(ms: number): string {
  const d = new Date(ms);
  return `${d.toLocaleDateString()} · ${d.toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" })}`;
}

export function NoteVersionsModal({
  visible,
  versions,
  onClose,
  onSaveSnapshot,
  onRestoreSnapshot,
}: {
  visible: boolean;
  versions: readonly KnowledgeNoteVersion[];
  onClose: () => void;
  onSaveSnapshot: (summary?: string | null) => Promise<void>;
  onRestoreSnapshot: (versionId: string) => Promise<void>;
}) {
  const palette = useThemePalette();
  const styles = useThemedStyles(createStyles);
  const [summary, setSummary] = useState("");
  const [busy, setBusy] = useState(false);

  async function handleSave() {
    setBusy(true);
    try {
      await onSaveSnapshot(summary.trim() || null);
      setSummary("");
    } finally {
      setBusy(false);
    }
  }

  async function handleRestore(versionId: string) {
    setBusy(true);
    try {
      await onRestoreSnapshot(versionId);
      onClose();
    } finally {
      setBusy(false);
    }
  }

  return (
    <Modal
      visible={visible}
      animationType="slide"
      presentationStyle="pageSheet"
      onRequestClose={onClose}
    >
      <ModalSafeArea style={styles.root}>
        <View style={styles.header}>
          <Text variant="subtitle">Version History</Text>
          <Button label="Done" size="sm" onPress={onClose} />
        </View>

        <ScrollView contentContainerStyle={styles.body} keyboardShouldPersistTaps="handled">
          <Card style={styles.captureCard}>
            <SectionLabel label="Save Snapshot" />
            <View style={styles.captureRow}>
              <TextInput
                value={summary}
                onChangeText={setSummary}
                placeholder="Optional snapshot label (e.g. Before refactor)"
                placeholderTextColor={palette.fgSubtle}
                style={styles.summaryInput}
              />
              <Button label="Save" size="sm" loading={busy} onPress={() => void handleSave()} />
            </View>
          </Card>

          <SectionLabel label={`Snapshots (${versions.length})`} />

          {versions.length === 0 ? (
            <Card>
              <Text variant="muted">
                No snapshots saved for this note yet. Tap Save above to capture a restore point.
              </Text>
            </Card>
          ) : (
            versions.map((ver) => (
              <Card key={ver.id} style={styles.verCard}>
                <View style={styles.verTop}>
                  <View style={styles.verMeta}>
                    <RNText style={styles.verTitle} numberOfLines={1}>
                      {ver.summary || ver.title}
                    </RNText>
                    <RNText style={styles.verTime}>{formatTimestamp(ver.capturedAtMs)}</RNText>
                  </View>
                  <Pressable
                    disabled={busy}
                    onPress={() => void handleRestore(ver.id)}
                    style={styles.restoreBtn}
                    hitSlop={6}
                  >
                    <Ionicons name="refresh-outline" size={14} color={palette.invertedFg} />
                    <RNText style={styles.restoreText}>Restore</RNText>
                  </Pressable>
                </View>
                <RNText style={styles.verExcerpt} numberOfLines={3}>
                  {extractPlainExcerpt(ver.bodyMd, 140) || "Empty note"}
                </RNText>
              </Card>
            ))
          )}
        </ScrollView>
      </ModalSafeArea>
    </Modal>
  );
}

const createStyles = (palette: ThemePalette) =>
  StyleSheet.create({
    root: { flex: 1, backgroundColor: palette.bg },
    header: {
      flexDirection: "row",
      alignItems: "center",
      justifyContent: "space-between",
      paddingHorizontal: 16,
      paddingVertical: 12,
      borderBottomWidth: StyleSheet.hairlineWidth,
      borderBottomColor: palette.border,
      backgroundColor: palette.surface,
    },
    body: { padding: 16, gap: 12 },
    captureCard: { gap: 10 },
    captureRow: { flexDirection: "row", alignItems: "center", gap: 8 },
    summaryInput: {
      flex: 1,
      height: 38,
      paddingHorizontal: 10,
      borderRadius: 10,
      borderWidth: 1,
      borderColor: palette.border,
      backgroundColor: palette.surfaceAlt,
      fontSize: 13.5,
      color: palette.fg,
    },
    verCard: { gap: 8 },
    verTop: {
      flexDirection: "row",
      alignItems: "center",
      justifyContent: "space-between",
      gap: 10,
    },
    verMeta: { flex: 1, gap: 2 },
    verTitle: { fontSize: 14, fontWeight: "700", color: palette.fg },
    verTime: { fontSize: 11.5, color: palette.fgMuted, ...TABULAR_NUMS },
    restoreBtn: {
      flexDirection: "row",
      alignItems: "center",
      gap: 4,
      paddingHorizontal: 10,
      paddingVertical: 6,
      borderRadius: 8,
      backgroundColor: palette.invertedBg,
    },
    restoreText: { fontSize: 12, fontWeight: "700", color: palette.invertedFg },
    verExcerpt: { fontSize: 12.5, color: palette.fgMuted, lineHeight: 18 },
  });
