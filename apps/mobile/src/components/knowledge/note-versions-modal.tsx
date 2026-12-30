import { Ionicons } from "@expo/vector-icons";
import { useState } from "react";
import { Pressable, Text as RNText, StyleSheet, TextInput, View } from "react-native";
import { extractPlainExcerpt } from "../../lib/knowledge-markdown";
import type { KnowledgeNoteVersion } from "../../state/knowledge-store";
import { MONO_FONT, TABULAR_NUMS, useThemePalette, useThemedStyles } from "../../theme/bw";
import { getModuleAccent } from "../../theme/module-accents";
import type { ThemePalette } from "../../theme/themes";
import { BottomSheet, HudCard, HudEmpty } from "../hud";
import { SectionLabel } from "../primitives";
import { Button } from "../ui";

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
  const knowledgeAccent = getModuleAccent("knowledge", palette.isDark);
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
    <BottomSheet
      visible={visible}
      tall
      title="Version History"
      subtitle={`${versions.length} ${versions.length === 1 ? "snapshot" : "snapshots"} saved`}
      onClose={onClose}
      footer={<Button label="Done" variant="accent" onPress={onClose} />}
    >
      <HudCard accent={knowledgeAccent.fg} style={styles.captureCard}>
        <SectionLabel label="Save Snapshot" />
        <View style={styles.captureRow}>
          <TextInput
            value={summary}
            onChangeText={setSummary}
            placeholder="Optional snapshot label (e.g. Before refactor)"
            placeholderTextColor={palette.fgSubtle}
            style={styles.summaryInput}
          />
          <Button
            label="Save"
            size="sm"
            variant="accent"
            loading={busy}
            onPress={() => void handleSave()}
          />
        </View>
      </HudCard>

      <SectionLabel label={`Snapshots (${versions.length})`} />

      {versions.length === 0 ? (
        <HudEmpty
          icon="time-outline"
          title="No Snapshots Yet"
          hint="Tap Save above to capture a restore point for this note."
        />
      ) : (
        versions.map((ver) => (
          <HudCard key={ver.id} accent={palette.borderStrong} style={styles.verCard}>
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
                style={[styles.restoreBtn, { backgroundColor: knowledgeAccent.fg }]}
                hitSlop={6}
              >
                <Ionicons name="refresh-outline" size={14} color={palette.accentFg} />
                <RNText style={[styles.restoreText, { color: palette.accentFg }]}>Restore</RNText>
              </Pressable>
            </View>
            <RNText style={styles.verExcerpt} numberOfLines={3}>
              {extractPlainExcerpt(ver.bodyMd, 140) || "Empty note"}
            </RNText>
          </HudCard>
        ))
      )}
    </BottomSheet>
  );
}

const createStyles = (palette: ThemePalette) =>
  StyleSheet.create({
    captureCard: { gap: 10 },
    captureRow: { flexDirection: "row", alignItems: "center", gap: 8 },
    summaryInput: {
      flex: 1,
      height: 40,
      paddingHorizontal: 12,
      borderRadius: 12,
      borderWidth: 1,
      borderColor: palette.border,
      backgroundColor: palette.bgSecondary,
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
    verTitle: { fontSize: 14.5, fontWeight: "800", color: palette.fg },
    verTime: {
      fontFamily: MONO_FONT,
      fontSize: 11,
      color: palette.fgMuted,
      ...TABULAR_NUMS,
    },
    restoreBtn: {
      flexDirection: "row",
      alignItems: "center",
      gap: 4,
      paddingHorizontal: 11,
      paddingVertical: 7,
      borderRadius: 10,
    },
    restoreText: { fontSize: 12, fontWeight: "800" },
    verExcerpt: { fontSize: 12.5, color: palette.fgMuted, lineHeight: 18 },
  });
