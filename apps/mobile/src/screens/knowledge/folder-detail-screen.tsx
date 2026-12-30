import { Ionicons } from "@expo/vector-icons";
import { useRouter } from "expo-router";
import { useEffect, useMemo, useState } from "react";
import { Pressable, Text as RNText, StyleSheet, View } from "react-native";
import { HudCard, HudEmpty, HudHero } from "../../components/hud";
import { FolderFormModal } from "../../components/knowledge/folder-form-modal";
import { NoteCard } from "../../components/knowledge/note-card";
import { NavHeader, Screen, SectionLabel } from "../../components/primitives";
import { Badge, Button, Card, LoadingState, Text } from "../../components/ui";
import {
  getDescendantFolderIds,
  getFolderPath,
  useKnowledgeStore,
} from "../../state/knowledge-store";
import { useXpStore } from "../../state/xp-store";
import { TABULAR_NUMS, useThemePalette, useThemedStyles } from "../../theme/bw";
import { getModuleAccent } from "../../theme/module-accents";
import type { ThemePalette } from "../../theme/themes";

export function FolderDetailScreen({ folderId }: { folderId: string }) {
  const palette = useThemePalette();
  const styles = useThemedStyles(createStyles);
  const router = useRouter();
  const knowledgeAccent = getModuleAccent("knowledge", palette.isDark);

  const isUnfiled = folderId === "unfiled";
  const folders = useKnowledgeStore((s) => s.folders);
  const notes = useKnowledgeStore((s) => s.notes);
  const stages = useKnowledgeStore((s) => s.stages);
  const loading = useKnowledgeStore((s) => s.loading);
  const loadKnowledge = useKnowledgeStore((s) => s.loadKnowledge);
  const createNote = useKnowledgeStore((s) => s.createNote);
  const togglePinHub = useKnowledgeStore((s) => s.togglePinHub);
  const createFolder = useKnowledgeStore((s) => s.createFolder);
  const updateFolder = useKnowledgeStore((s) => s.updateFolder);
  const deleteFolder = useKnowledgeStore((s) => s.deleteFolder);
  const { summary: xpSummary, loadXp } = useXpStore();

  const [folderModalOpen, setFolderModalOpen] = useState(false);
  const [creatingSubfolder, setCreatingSubfolder] = useState(false);

  useEffect(() => {
    void loadXp();
  }, [loadXp]);

  const folder = useMemo(
    () => (isUnfiled ? null : (folders.find((f) => f.id === folderId) ?? null)),
    [isUnfiled, folders, folderId],
  );

  useEffect(() => {
    if (!isUnfiled && !folder && !loading) {
      void loadKnowledge();
    }
  }, [isUnfiled, folder, loading, loadKnowledge]);

  const stageMap = useMemo(() => new Map(stages.map((s) => [s.id, s.label])), [stages]);

  const childFolders = useMemo(() => {
    if (isUnfiled || !folder) return [];
    return folders
      .filter((f) => f.parentId === folder.id)
      .sort((a, b) => a.sortOrder - b.sortOrder || a.name.localeCompare(b.name));
  }, [isUnfiled, folder, folders]);

  const directNotes = useMemo(() => {
    const targetId = isUnfiled ? null : folder?.id;
    if (targetId === undefined) return [];
    return notes.filter((n) => n.folderId === targetId);
  }, [isUnfiled, folder, notes]);

  const totalSubtreeNotes = useMemo(() => {
    if (isUnfiled || !folder) return directNotes.length;
    const subtreeIds = getDescendantFolderIds(folders, folder.id);
    return notes.filter((n) => n.folderId !== null && subtreeIds.has(n.folderId)).length;
  }, [isUnfiled, folder, folders, notes, directNotes.length]);

  if (!isUnfiled && !folder) {
    return (
      <Screen header={<NavHeader title="Folder" onBack={() => router.back()} />}>
        {loading ? (
          <LoadingState label="Loading folder..." />
        ) : (
          <Card>
            <Text variant="muted">Folder not found.</Text>
          </Card>
        )}
      </Screen>
    );
  }

  const title = isUnfiled ? "Unfiled (Root)" : (folder?.name ?? "Folder");
  const fullPath = isUnfiled ? "Root" : getFolderPath(folders, folder?.id ?? null);

  function handleNewNote() {
    const id = createNote({
      title: "Untitled Note",
      bodyMd: "",
      folderId: isUnfiled ? null : (folder?.id ?? null),
      statusId: stages[0]?.id,
    });
    router.push(`/modules/knowledge/${id}`);
  }

  return (
    <Screen
      header={
        <NavHeader
          title={title}
          onBack={() => router.back()}
          right={
            <View style={styles.headerRight}>
              {!isUnfiled && folder ? (
                <Pressable
                  onPress={() => {
                    setCreatingSubfolder(false);
                    setFolderModalOpen(true);
                  }}
                  hitSlop={8}
                  style={styles.iconBtn}
                >
                  <Ionicons name="create-outline" size={18} color={palette.fg} />
                </Pressable>
              ) : null}
              <Pressable onPress={handleNewNote} hitSlop={8} style={styles.iconBtn}>
                <Ionicons name="add" size={22} color={palette.fg} />
              </Pressable>
            </View>
          }
        />
      }
    >
      <View style={styles.stack}>
        <HudHero
          kicker={isUnfiled ? "Root Directory" : fullPath}
          title={title}
          summary={xpSummary}
          accent={knowledgeAccent.fg}
          stats={
            isUnfiled
              ? [{ label: "Notes", value: `${directNotes.length}`, color: knowledgeAccent.fg }]
              : [
                  { label: "Subfolders", value: `${childFolders.length}` },
                  { label: "Direct", value: `${directNotes.length}`, color: knowledgeAccent.fg },
                  { label: "Total", value: `${totalSubtreeNotes}` },
                ]
          }
        />

        {!isUnfiled && folder ? (
          <View style={styles.section}>
            <View style={styles.rowBetween}>
              <SectionLabel label="Subfolders" />
              <Pressable
                onPress={() => {
                  setCreatingSubfolder(true);
                  setFolderModalOpen(true);
                }}
                hitSlop={6}
              >
                <RNText style={[styles.inlineLink, { color: knowledgeAccent.fg }]}>
                  + Subfolder
                </RNText>
              </Pressable>
            </View>

            {childFolders.length === 0 ? (
              <HudEmpty
                icon="folder-open-outline"
                title="No Subfolders"
                hint={`Create a subfolder inside ${folder.name} to organize deeper.`}
              />
            ) : (
              childFolders.map((child) => {
                const subCount = folders.filter((f) => f.parentId === child.id).length;
                const subtreeIds = getDescendantFolderIds(folders, child.id);
                const noteCount = notes.filter(
                  (n) => n.folderId !== null && subtreeIds.has(n.folderId),
                ).length;
                const subtitleParts = [
                  subCount > 0
                    ? `${subCount} ${subCount === 1 ? "subfolder" : "subfolders"}`
                    : null,
                  `${noteCount} ${noteCount === 1 ? "note" : "notes"}`,
                ].filter(Boolean);

                return (
                  <HudCard
                    key={child.id}
                    accent={knowledgeAccent.fg}
                    onPress={() => router.push(`/modules/knowledge/folder/${child.id}`)}
                    style={styles.folderTile}
                  >
                    <View style={styles.folderRow}>
                      <View
                        style={[
                          styles.folderIconBox,
                          {
                            backgroundColor: knowledgeAccent.bg,
                            borderColor: knowledgeAccent.border,
                          },
                        ]}
                      >
                        <Ionicons name={child.icon} size={17} color={knowledgeAccent.fg} />
                      </View>
                      <View style={styles.flex}>
                        <RNText style={styles.folderName} numberOfLines={1}>
                          {child.name}
                        </RNText>
                        <RNText style={styles.folderSub} numberOfLines={1}>
                          {subtitleParts.join(" · ")}
                        </RNText>
                      </View>
                      <Badge label={`${noteCount}`} />
                      <Ionicons name="chevron-forward" size={16} color={palette.fgSubtle} />
                    </View>
                  </HudCard>
                );
              })
            )}
          </View>
        ) : null}

        <View style={styles.section}>
          <View style={styles.rowBetween}>
            <SectionLabel label={`Notes (${directNotes.length})`} />
            <Pressable onPress={handleNewNote} hitSlop={6}>
              <RNText style={[styles.inlineLink, { color: knowledgeAccent.fg }]}>+ New Note</RNText>
            </Pressable>
          </View>

          {directNotes.length === 0 ? (
            <HudEmpty
              icon="document-text-outline"
              title="No Notes Here"
              hint={`No notes directly in ${title}.`}
              action={
                <Button label="+ New Note" size="sm" variant="accent" onPress={handleNewNote} />
              }
            />
          ) : (
            directNotes.map((note) => (
              <NoteCard
                key={note.id}
                note={note}
                folderPath={fullPath}
                stageLabel={stageMap.get(note.statusId) ?? "Note"}
                onPress={() => router.push(`/modules/knowledge/${note.id}`)}
                onTogglePin={() => togglePinHub(note.id)}
              />
            ))
          )}
        </View>
      </View>

      {!isUnfiled && folder ? (
        <FolderFormModal
          visible={folderModalOpen}
          editingFolder={creatingSubfolder ? null : folder}
          defaultParentId={creatingSubfolder ? folder.id : folder.parentId}
          folders={folders}
          onClose={() => setFolderModalOpen(false)}
          onSave={(values) => {
            if (creatingSubfolder) {
              createFolder(values);
            } else {
              updateFolder(folder.id, values);
            }
          }}
          onDelete={
            creatingSubfolder
              ? undefined
              : (id) => {
                  deleteFolder(id);
                  router.back();
                }
          }
        />
      ) : null}
    </Screen>
  );
}

const createStyles = (palette: ThemePalette) =>
  StyleSheet.create({
    flex: { flex: 1 },
    stack: { gap: 16 },
    section: { gap: 10 },
    headerRight: { flexDirection: "row", alignItems: "center", gap: 6 },
    iconBtn: {
      width: 32,
      height: 32,
      borderRadius: 8,
      alignItems: "center",
      justifyContent: "center",
    },
    rowBetween: {
      flexDirection: "row",
      alignItems: "center",
      justifyContent: "space-between",
      gap: 8,
    },
    inlineLink: { fontSize: 13, fontWeight: "700" },
    folderTile: { paddingVertical: 12, paddingRight: 14 },
    folderRow: { flexDirection: "row", alignItems: "center", gap: 12 },
    folderIconBox: {
      width: 36,
      height: 36,
      borderRadius: 11,
      borderWidth: 1,
      alignItems: "center",
      justifyContent: "center",
    },
    folderName: { fontSize: 14.5, fontWeight: "800", color: palette.fg },
    folderSub: { fontSize: 12, color: palette.fgMuted, ...TABULAR_NUMS },
  });
