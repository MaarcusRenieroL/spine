import { Ionicons } from "@expo/vector-icons";
import { useRouter } from "expo-router";
import { useMemo } from "react";
import { Pressable, StyleSheet, View } from "react-native";
import { NoteCard } from "../../components/knowledge/note-card";
import { NavHeader, Screen, SectionLabel } from "../../components/primitives";
import { Button, Card, Text } from "../../components/ui";
import { getFolderPath, useKnowledgeStore } from "../../state/knowledge-store";
import { useThemePalette } from "../../theme/bw";

export function TagDetailScreen({ tag }: { tag: string }) {
  const palette = useThemePalette();
  const router = useRouter();

  const folders = useKnowledgeStore((s) => s.folders);
  const notes = useKnowledgeStore((s) => s.notes);
  const stages = useKnowledgeStore((s) => s.stages);
  const createNote = useKnowledgeStore((s) => s.createNote);
  const togglePinHub = useKnowledgeStore((s) => s.togglePinHub);

  const stageMap = useMemo(() => new Map(stages.map((s) => [s.id, s.label])), [stages]);
  const taggedNotes = useMemo(() => notes.filter((n) => n.tags.includes(tag)), [notes, tag]);

  function handleCreateWithTag() {
    const id = createNote({
      title: "Untitled Note",
      bodyMd: "",
      folderId: null,
      statusId: stages[0]?.id,
      tags: tag ? [tag] : [],
    });
    router.push(`/modules/knowledge/${id}`);
  }

  return (
    <Screen
      header={
        <NavHeader
          title={`#${tag}`}
          onBack={() => router.back()}
          right={
            <Pressable onPress={handleCreateWithTag} hitSlop={8} style={styles.iconBtn}>
              <Ionicons name="add" size={22} color={palette.fg} />
            </Pressable>
          }
        />
      }
    >
      <View style={styles.stack}>
        <SectionLabel
          label={`${taggedNotes.length} ${taggedNotes.length === 1 ? "Note" : "Notes"}`}
        />

        {taggedNotes.length === 0 ? (
          <Card style={styles.emptyCard}>
            <Text variant="muted">No notes tagged #{tag} yet.</Text>
            <Button label={`+ New #${tag} Note`} size="sm" onPress={handleCreateWithTag} />
          </Card>
        ) : (
          taggedNotes.map((note) => (
            <NoteCard
              key={note.id}
              note={note}
              folderPath={getFolderPath(folders, note.folderId)}
              stageLabel={stageMap.get(note.statusId) ?? "Note"}
              onPress={() => router.push(`/modules/knowledge/${note.id}`)}
              onTogglePin={() => togglePinHub(note.id)}
            />
          ))
        )}
      </View>
    </Screen>
  );
}

const styles = StyleSheet.create({
  stack: { gap: 12 },
  iconBtn: {
    width: 32,
    height: 32,
    borderRadius: 8,
    alignItems: "center",
    justifyContent: "center",
  },
  emptyCard: { gap: 10, alignItems: "flex-start" },
});
