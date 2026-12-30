import { Ionicons } from "@expo/vector-icons";
import * as DocumentPicker from "expo-document-picker";
import * as FileSystem from "expo-file-system";
import { useRouter } from "expo-router";
import { useEffect, useMemo, useState } from "react";
import { Pressable, Text as RNText, StyleSheet, View } from "react-native";
import { HudEmpty, HudHero } from "../../components/hud";
import { NoteCard } from "../../components/knowledge/note-card";
import { NavHeader, Screen, SectionLabel, SegmentedControl } from "../../components/primitives";
import { Button, ErrorBanner } from "../../components/ui";
import { extractWikiLinks, getBacklinks } from "../../lib/knowledge-links";
import { getFolderPath, useKnowledgeStore } from "../../state/knowledge-store";
import { useXpStore } from "../../state/xp-store";
import { useThemePalette, useThemedStyles } from "../../theme/bw";
import { getModuleAccent } from "../../theme/module-accents";
import type { ThemePalette } from "../../theme/themes";

type TriageMode = "INBOX" | "ORPHANS";

export function TriageScreen() {
  const palette = useThemePalette();
  const styles = useThemedStyles(createStyles);
  const router = useRouter();
  const knowledgeAccent = getModuleAccent("knowledge", palette.isDark);

  const notes = useKnowledgeStore((s) => s.notes);
  const folders = useKnowledgeStore((s) => s.folders);
  const stages = useKnowledgeStore((s) => s.stages);
  const updateNote = useKnowledgeStore((s) => s.updateNote);
  const togglePinHub = useKnowledgeStore((s) => s.togglePinHub);
  const importMarkdownNote = useKnowledgeStore((s) => s.importMarkdownNote);
  const { summary: xpSummary, loadXp } = useXpStore();

  const [mode, setMode] = useState<TriageMode>("INBOX");
  const [importError, setImportError] = useState<string | null>(null);

  useEffect(() => {
    void loadXp();
  }, [loadXp]);

  const stageMap = useMemo(() => new Map(stages.map((s) => [s.id, s.label])), [stages]);
  const inboxStageId = stages[0]?.id ?? "stage-inbox";
  const nextStage = stages[1] ?? stages[0];

  const inboxNotes = useMemo(
    () => notes.filter((n) => n.statusId === inboxStageId),
    [notes, inboxStageId],
  );

  const orphanNotes = useMemo(() => {
    return notes.filter((n) => {
      const outgoing = extractWikiLinks(n.bodyMd);
      const incoming = getBacklinks(notes, n);
      return outgoing.length === 0 && incoming.length === 0;
    });
  }, [notes]);

  const activeList = mode === "INBOX" ? inboxNotes : orphanNotes;

  async function handleImportMarkdown() {
    setImportError(null);
    try {
      const res = await DocumentPicker.getDocumentAsync({
        type: ["text/markdown", "text/plain", "*/*"],
        copyToCacheDirectory: true,
      });
      if (res.canceled || !res.assets?.[0]) return;
      const asset = res.assets[0];
      const content = await FileSystem.readAsStringAsync(asset.uri);
      const fallbackTitle = (asset.name ?? "Imported Note").replace(/\.(md|markdown|txt)$/i, "");
      const newId = importMarkdownNote(content, fallbackTitle, null);
      router.push(`/modules/knowledge/${newId}`);
    } catch (err) {
      setImportError(err instanceof Error ? err.message : "Failed to import .md file");
    }
  }

  return (
    <Screen
      header={
        <NavHeader
          title="Triage & Import"
          onBack={() => router.back()}
          right={
            <Pressable
              onPress={() => void handleImportMarkdown()}
              style={[styles.importBtn, { backgroundColor: knowledgeAccent.fg }]}
              hitSlop={8}
            >
              <Ionicons name="download-outline" size={16} color={palette.accentFg} />
              <RNText style={[styles.importBtnText, { color: palette.accentFg }]}>.md</RNText>
            </Pressable>
          }
        />
      }
    >
      <View style={styles.stack}>
        <HudHero
          kicker="Triage & Graph"
          title="Inbox & Orphans"
          summary={xpSummary}
          accent={knowledgeAccent.fg}
          stats={[
            { label: "Inbox", value: `${inboxNotes.length}`, color: knowledgeAccent.fg },
            { label: "Orphans", value: `${orphanNotes.length}` },
            { label: "Total", value: `${notes.length}` },
          ]}
        />

        <ErrorBanner message={importError} onDismiss={() => setImportError(null)} />

        <SegmentedControl<TriageMode>
          value={mode}
          onChange={setMode}
          options={[
            { value: "INBOX", label: `Inbox (${inboxNotes.length})` },
            { value: "ORPHANS", label: `Orphans (${orphanNotes.length})` },
          ]}
        />

        <SectionLabel
          label={
            mode === "INBOX"
              ? "Inbox Notes Awaiting Triage"
              : "Orphan Notes (0 Backlinks & 0 Outgoing Links)"
          }
        />

        {activeList.length === 0 ? (
          <HudEmpty
            icon="checkmark-done-outline"
            title="All Clear"
            hint={
              mode === "INBOX"
                ? "No notes sitting in Inbox."
                : "Every note is connected to the knowledge graph."
            }
            action={
              <Button
                label="Import .md File"
                variant="outline"
                onPress={() => void handleImportMarkdown()}
              />
            }
          />
        ) : (
          activeList.map((note) => (
            <NoteCard
              key={note.id}
              note={note}
              folderPath={getFolderPath(folders, note.folderId)}
              stageLabel={stageMap.get(note.statusId) ?? "Note"}
              onPress={() => router.push(`/modules/knowledge/${note.id}`)}
              onTogglePin={() => togglePinHub(note.id)}
              rightAction={
                nextStage && note.statusId !== nextStage.id ? (
                  <Pressable
                    onPress={(e) => {
                      e.stopPropagation();
                      updateNote(note.id, { statusId: nextStage.id });
                    }}
                    style={[styles.advanceBtn, { borderColor: knowledgeAccent.border }]}
                    hitSlop={6}
                  >
                    <RNText style={[styles.advanceText, { color: knowledgeAccent.fg }]}>
                      → {nextStage.label}
                    </RNText>
                  </Pressable>
                ) : undefined
              }
            />
          ))
        )}
      </View>
    </Screen>
  );
}

const createStyles = (palette: ThemePalette) =>
  StyleSheet.create({
    stack: { gap: 12 },
    importBtn: {
      flexDirection: "row",
      alignItems: "center",
      gap: 4,
      paddingHorizontal: 11,
      paddingVertical: 6,
      borderRadius: 999,
    },
    importBtnText: { fontSize: 12, fontWeight: "800" },
    advanceBtn: {
      paddingHorizontal: 9,
      paddingVertical: 4,
      borderRadius: 8,
      backgroundColor: palette.bgSecondary,
      borderWidth: 1,
    },
    advanceText: { fontSize: 11.5, fontWeight: "700" },
  });
