import { Ionicons } from "@expo/vector-icons";
import type { ReactNode } from "react";
import { Pressable, Text as RNText, StyleSheet, View } from "react-native";
import { extractPlainExcerpt } from "../../lib/knowledge-markdown";
import type { KnowledgeNote } from "../../state/knowledge-store";
import { MONO_FONT, TABULAR_NUMS, useThemePalette, useThemedStyles } from "../../theme/bw";
import { getModuleAccent } from "../../theme/module-accents";
import type { ThemePalette } from "../../theme/themes";
import { HudCard } from "../hud";
import { Badge } from "../ui";

function formatRelativeTime(tsMs: number): string {
  const diffMins = Math.max(1, Math.floor((Date.now() - tsMs) / 60000));
  if (diffMins < 60) return `${diffMins}m ago`;
  const diffHrs = Math.floor(diffMins / 60);
  if (diffHrs < 24) return `${diffHrs}h ago`;
  const diffDays = Math.floor(diffHrs / 24);
  return `${diffDays}d ago`;
}

export function NoteCard({
  note,
  folderPath,
  stageLabel,
  onPress,
  onTogglePin,
  rightAction,
}: {
  note: KnowledgeNote;
  folderPath: string;
  stageLabel: string;
  onPress: () => void;
  onTogglePin: () => void;
  rightAction?: ReactNode;
}) {
  const palette = useThemePalette();
  const styles = useThemedStyles(createStyles);
  const knowledgeAccent = getModuleAccent("knowledge", palette.isDark);
  const excerpt = extractPlainExcerpt(note.bodyMd);

  return (
    <HudCard
      accent={note.isPinnedHub ? knowledgeAccent.fg : palette.borderStrong}
      onPress={onPress}
      style={styles.noteCard}
    >
      <View style={styles.noteTopRow}>
        <View style={styles.noteBadges}>
          <Badge label={stageLabel} tone={note.isPinnedHub ? "accent" : "default"} />
          <RNText style={styles.folderBreadcrumb} numberOfLines={1}>
            {folderPath}
          </RNText>
        </View>
        <View style={styles.noteTopRight}>
          <RNText style={styles.timeText}>{formatRelativeTime(note.updatedAtMs)}</RNText>
          <Pressable
            onPress={(e) => {
              e.stopPropagation();
              onTogglePin();
            }}
            hitSlop={8}
            accessibilityLabel={note.isPinnedHub ? "Unpin hub" : "Pin hub"}
          >
            <Ionicons
              name={note.isPinnedHub ? "pin" : "pin-outline"}
              size={15}
              color={note.isPinnedHub ? knowledgeAccent.fg : palette.fgSubtle}
            />
          </Pressable>
        </View>
      </View>

      <RNText style={styles.noteTitle} numberOfLines={1}>
        {note.title}
      </RNText>

      {excerpt ? (
        <RNText style={styles.noteExcerpt} numberOfLines={2}>
          {excerpt}
        </RNText>
      ) : null}

      {note.tags.length > 0 || rightAction ? (
        <View style={styles.noteFooter}>
          <View style={styles.tagRow}>
            {note.tags.slice(0, 4).map((tag) => (
              <View key={tag} style={styles.tagPill}>
                <RNText style={styles.tagText}>#{tag}</RNText>
              </View>
            ))}
          </View>
          {rightAction}
        </View>
      ) : null}
    </HudCard>
  );
}

const createStyles = (palette: ThemePalette) =>
  StyleSheet.create({
    noteCard: { gap: 7, paddingVertical: 14, paddingRight: 14 },
    noteTopRow: {
      flexDirection: "row",
      alignItems: "center",
      justifyContent: "space-between",
      gap: 8,
    },
    noteBadges: { flexDirection: "row", alignItems: "center", gap: 8, flex: 1 },
    folderBreadcrumb: {
      fontFamily: MONO_FONT,
      fontSize: 11,
      color: palette.fgMuted,
      flexShrink: 1,
    },
    noteTopRight: { flexDirection: "row", alignItems: "center", gap: 8 },
    timeText: {
      fontFamily: MONO_FONT,
      fontSize: 11,
      color: palette.fgSubtle,
      ...TABULAR_NUMS,
    },
    noteTitle: { fontSize: 15.5, fontWeight: "800", letterSpacing: -0.2, color: palette.fg },
    noteExcerpt: { fontSize: 13, color: palette.fgMuted, lineHeight: 18 },
    noteFooter: {
      flexDirection: "row",
      alignItems: "center",
      justifyContent: "space-between",
      gap: 8,
      marginTop: 2,
    },
    tagRow: { flexDirection: "row", flexWrap: "wrap", gap: 6, flex: 1 },
    tagPill: {
      paddingHorizontal: 8,
      paddingVertical: 3,
      borderRadius: 8,
      backgroundColor: palette.bgSecondary,
      borderWidth: 1,
      borderColor: palette.border,
    },
    tagText: { fontSize: 11.5, fontWeight: "600", color: palette.fgMuted },
  });
