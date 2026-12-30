import { Ionicons } from "@expo/vector-icons";
import { useRouter } from "expo-router";
import { useEffect, useMemo } from "react";
import { Pressable, StyleSheet, View } from "react-native";
import { HudEmpty, HudHero } from "../../components/hud";
import { NoteCard } from "../../components/knowledge/note-card";
import { NavHeader, Screen, SectionLabel } from "../../components/primitives";
import { Button } from "../../components/ui";
import { getFolderPath, useKnowledgeStore } from "../../state/knowledge-store";
import { useXpStore } from "../../state/xp-store";
import { useThemePalette } from "../../theme/bw";
import { getModuleAccent } from "../../theme/module-accents";

export function TagDetailScreen({ tag }: { tag: string }) {
  const palette = useThemePalette();
  const router = useRouter();
  const knowledgeAccent = getModuleAccent("knowledge", palette.isDark);

  const folders = useKnowledgeStore((s) => s.folders);
  const notes = useKnowledgeStore((s) => s.notes);
  const stages = useKnowledgeStore((s) => s.stages);
  const createNote = useKnowledgeStore((s) => s.createNote);
  const togglePinHub = useKnowledgeStore((s) => s.togglePinHub);
  const { summary: xpSummary, loadXp } = useXpStore();

  useEffect(() => {
    void loadXp();
  }, [loadXp]);

  const stageMap = useMemo(() => new Map(stages.map((s) => [s.id, s.label])), [stages]);
  const taggedNotes = useMemo(() => notes.filter((n) => n.tags.includes(tag)), [notes, tag]);
  const pinnedCount = useMemo(() => taggedNotes.filter((n) => n.isPinnedHub).length, [taggedNotes]);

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
        <HudHero
          kicker="Tag Index"
          title={`#${tag}`}
          summary={xpSummary}
          accent={knowledgeAccent.fg}
          stats={[
            { label: "Notes", value: `${taggedNotes.length}`, color: knowledgeAccent.fg },
            { label: "Pinned", value: `${pinnedCount}` },
          ]}
        />

        <SectionLabel
          label={`${taggedNotes.length} ${taggedNotes.length === 1 ? "Note" : "Notes"}`}
        />

        {taggedNotes.length === 0 ? (
          <HudEmpty
            icon="pricetag-outline"
            title={`No #${tag} Notes`}
            hint={`Create a note tagged #${tag} to start building this topic.`}
            action={
              <Button
                label={`+ New #${tag} Note`}
                size="sm"
                variant="accent"
                onPress={handleCreateWithTag}
              />
            }
          />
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
});
