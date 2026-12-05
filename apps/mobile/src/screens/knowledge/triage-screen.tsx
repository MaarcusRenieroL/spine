import { Ionicons } from "@expo/vector-icons";
import * as DocumentPicker from "expo-document-picker";
import * as FileSystem from "expo-file-system";
import { useRouter } from "expo-router";
import { useMemo, useState } from "react";
import { Pressable, Text as RNText, StyleSheet, View } from "react-native";
import { NoteCard } from "../../components/knowledge/note-card";
import { NavHeader, Screen, SectionLabel, SegmentedControl } from "../../components/primitives";
import { Button, Card, ErrorBanner, Text } from "../../components/ui";
import { extractWikiLinks, getBacklinks } from "../../lib/knowledge-links";
import { getFolderPath, useKnowledgeStore } from "../../state/knowledge-store";
import { useThemePalette, useThemedStyles } from "../../theme/bw";
import type { ThemePalette } from "../../theme/themes";

type TriageMode = "INBOX" | "ORPHANS";

export function TriageScreen() {
  const palette = useThemePalette();
  const styles = useThemedStyles(createStyles);
  const router = useRouter();

  const notes = useKnowledgeStore((s) => s.notes);
  const folders = useKnowledgeStore((s) => s.folders);
  const stages = useKnowledgeStore((s) => s.stages);
  const updateNote = useKnowledgeStore((s) => s.updateNote);
  const togglePinHub = useKnowledgeStore((s) => s.togglePinHub);
  const importMarkdownNote = useKnowledgeStore((s) => s.importMarkdownNote);

  const [mode, setMode] = useState<TriageMode>("INBOX");
  const [importError, setImportError] = useState<string | null>(null);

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
              style={styles.importBtn}
              hitSlop={8}
            >
              <Ionicons name="download-outline" size={16} color={palette.invertedFg} />
              <RNText style={styles.importBtnText}>.md</RNText>
            </Pressable>
          }
        />
      }
    >
      <View style={styles.stack}>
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
          <Card style={styles.emptyCard}>
            <Text variant="subtitle">All Clear</Text>
            <Text variant="muted">
              {mode === "INBOX"
                ? "No notes sitting in Inbox."
                : "Every note is connected to the knowledge graph."}
            </Text>
            <Button
              label="Import .md File"
              variant="outline"
              onPress={() => void handleImportMarkdown()}
            />
          </Card>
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
                    onPress={() => updateNote(note.id, { statusId: nextStage.id })}
                    style={styles.advanceBtn}
                    hitSlop={6}
                  >
                    <RNText style={styles.advanceText}>→ {nextStage.label}</RNText>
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
      paddingHorizontal: 10,
      paddingVertical: 5,
      borderRadius: 999,
      backgroundColor: palette.invertedBg,
    },
    importBtnText: { fontSize: 12, fontWeight: "700", color: palette.invertedFg },
    emptyCard: { gap: 10, alignItems: "flex-start" },
    advanceBtn: {
      paddingHorizontal: 9,
      paddingVertical: 4,
      borderRadius: 8,
      backgroundColor: palette.surfaceAlt,
      borderWidth: 1,
      borderColor: palette.borderStrong,
    },
    advanceText: { fontSize: 11.5, fontWeight: "700", color: palette.fg },
  });
