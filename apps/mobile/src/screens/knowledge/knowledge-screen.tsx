import { Ionicons } from "@expo/vector-icons";
import { toDateString } from "@spine/core";
import { useRouter } from "expo-router";
import { useEffect, useMemo, useState } from "react";
import { Pressable, Text as RNText, ScrollView, StyleSheet, TextInput, View } from "react-native";
import { BOTTOM_DOCK_CLEARANCE } from "../../components/bottom-tab-bar";
import { FolderFormModal } from "../../components/knowledge/folder-form-modal";
import { NoteCard } from "../../components/knowledge/note-card";
import { PipelineSettingsModal } from "../../components/knowledge/pipeline-settings-modal";
import {
  ListGroup,
  ListRow,
  Screen,
  SectionLabel,
  SegmentedControl,
} from "../../components/primitives";
import {
  Badge,
  Button,
  Card,
  ErrorBanner,
  HeroBanner,
  LoadingState,
  Text,
} from "../../components/ui";
import {
  type KnowledgeNote,
  getDescendantFolderIds,
  getFolderPath,
  getTagCounts,
  resolveNoteSearchResults,
  useKnowledgeStore,
} from "../../state/knowledge-store";
import { TABULAR_NUMS, useThemePalette, useThemedStyles } from "../../theme/bw";
import type { ThemePalette } from "../../theme/themes";

type KnowledgeTab = "NOTES" | "FOLDERS" | "TAGS";
type NotesViewMode = "CARD" | "LIST" | "TABLE" | "BOARD";

export function KnowledgeScreen() {
  const palette = useThemePalette();
  const styles = useThemedStyles(createStyles);
  const router = useRouter();

  const loading = useKnowledgeStore((s) => s.loading);
  const saving = useKnowledgeStore((s) => s.saving);
  const error = useKnowledgeStore((s) => s.error);
  const stages = useKnowledgeStore((s) => s.stages);
  const folders = useKnowledgeStore((s) => s.folders);
  const notes = useKnowledgeStore((s) => s.notes);
  const bookmarks = useKnowledgeStore((s) => s.bookmarks);
  const journalEntries = useKnowledgeStore((s) => s.journalEntries);
  const loadKnowledge = useKnowledgeStore((s) => s.loadKnowledge);
  const clearError = useKnowledgeStore((s) => s.clearError);
  const seedSampleKnowledge = useKnowledgeStore((s) => s.seedSampleKnowledge);
  const createNote = useKnowledgeStore((s) => s.createNote);
  const updateNote = useKnowledgeStore((s) => s.updateNote);
  const togglePinHub = useKnowledgeStore((s) => s.togglePinHub);
  const createFolder = useKnowledgeStore((s) => s.createFolder);
  const addStage = useKnowledgeStore((s) => s.addStage);
  const renameStage = useKnowledgeStore((s) => s.renameStage);
  const moveStage = useKnowledgeStore((s) => s.moveStage);
  const deleteStage = useKnowledgeStore((s) => s.deleteStage);
  const searchNotesFts = useKnowledgeStore((s) => s.searchNotesFts);

  const [tab, setTab] = useState<KnowledgeTab>("NOTES");
  const [viewMode, setViewMode] = useState<NotesViewMode>("CARD");
  const [search, setSearch] = useState("");
  const [statusFilter, setStatusFilter] = useState<string>("ALL");
  const [folderModalOpen, setFolderModalOpen] = useState(false);
  const [pipelineModalOpen, setPipelineModalOpen] = useState(false);
  const [ftsSearch, setFtsSearch] = useState<{ query: string; notes: KnowledgeNote[] } | null>(
    null,
  );

  useEffect(() => {
    void loadKnowledge();
  }, [loadKnowledge]);

  useEffect(() => {
    const trimmed = search.trim();
    if (!trimmed) {
      setFtsSearch(null);
      return;
    }
    let cancelled = false;
    const timer = setTimeout(() => {
      searchNotesFts(trimmed)
        .then((hits) => {
          if (!cancelled) setFtsSearch({ query: trimmed, notes: hits });
        })
        .catch((err) => {
          console.error("Knowledge FTS search failed; falling back to in-memory search", err);
          if (!cancelled) setFtsSearch({ query: trimmed, notes: [] });
        });
    }, 250);
    return () => {
      cancelled = true;
      clearTimeout(timer);
    };
  }, [search, searchNotesFts]);

  const stageMap = useMemo(() => new Map(stages.map((s) => [s.id, s.label])), [stages]);
  const tagCounts = useMemo(() => getTagCounts(notes), [notes]);
  const pinnedHubs = useMemo(() => notes.filter((n) => n.isPinnedHub), [notes]);
  const query = search.trim().toLowerCase();

  const searchResults = useMemo(() => {
    const ftsHits = ftsSearch && ftsSearch.query.toLowerCase() === query ? ftsSearch.notes : null;
    return resolveNoteSearchResults({ notes, query, statusFilter, ftsHits });
  }, [notes, query, statusFilter, ftsSearch]);

  const rootFolders = useMemo(() => {
    return folders
      .filter((f) => f.parentId === null)
      .filter((f) => !query || f.name.toLowerCase().includes(query))
      .sort((a, b) => a.sortOrder - b.sortOrder || a.name.localeCompare(b.name));
  }, [folders, query]);

  const filteredTags = useMemo(() => {
    if (!query) return tagCounts;
    return tagCounts.filter((t) => t.tag.toLowerCase().includes(query));
  }, [tagCounts, query]);

  const unfiledCount = useMemo(() => notes.filter((n) => n.folderId === null).length, [notes]);
  const unreadBookmarks = useMemo(
    () => bookmarks.filter((b) => b.status !== "DONE").length,
    [bookmarks],
  );
  const todayStr = toDateString();
  const todayJournaled = useMemo(
    () => journalEntries.some((e) => e.entryDate === todayStr),
    [journalEntries, todayStr],
  );

  function handleQuickCreate() {
    const statusId = tab === "NOTES" && statusFilter !== "ALL" ? statusFilter : stages[0]?.id;
    const id = createNote({
      title: "Untitled Note",
      bodyMd: "",
      folderId: null,
      statusId,
    });
    router.push(`/modules/knowledge/${id}`);
  }

  const searchPlaceholder =
    tab === "NOTES"
      ? "Search notes, #tags, markdown..."
      : tab === "FOLDERS"
        ? "Filter folders..."
        : "Filter #tags...";

  return (
    <Screen
      contentStyle={{ paddingBottom: BOTTOM_DOCK_CLEARANCE }}
      refreshing={loading}
      onRefresh={loadKnowledge}
    >
      <View style={styles.container}>
        <HeroBanner
          kicker="Knowledge Base"
          title={`${notes.length} Notes · ${folders.length} Folders`}
          right={
            <Pressable onPress={handleQuickCreate} style={styles.heroAddBtn} hitSlop={8}>
              <Ionicons name="add" size={20} color={palette.invertedBg} />
            </Pressable>
          }
          metrics={[
            { label: "Pinned Hubs", value: `${pinnedHubs.length}` },
            { label: "Folders", value: `${folders.length}` },
            { label: "Tags", value: `${tagCounts.length}` },
          ]}
        />

        <View style={styles.bentoRow}>
          <Pressable
            style={styles.flex}
            onPress={() => router.push("/modules/knowledge/bookmarks")}
          >
            <Card style={styles.bentoCard}>
              <View style={styles.bentoTop}>
                <Ionicons name="bookmark-outline" size={18} color={palette.accent} />
                <Badge label={`${unreadBookmarks}`} />
              </View>
              <RNText style={styles.bentoTitle}>Reading Queue</RNText>
              <RNText style={styles.bentoSub}>{bookmarks.length} saved · highlights & cards</RNText>
            </Card>
          </Pressable>

          <Pressable style={styles.flex} onPress={() => router.push("/modules/knowledge/journal")}>
            <Card style={styles.bentoCard}>
              <View style={styles.bentoTop}>
                <Ionicons name="journal-outline" size={18} color={palette.accent} />
                <Badge label={todayJournaled ? "Logged" : "Today"} inverted={!todayJournaled} />
              </View>
              <RNText style={styles.bentoTitle}>Daily Journal</RNText>
              <RNText style={styles.bentoSub}>{journalEntries.length} entries · encrypted</RNText>
            </Card>
          </Pressable>
        </View>

        <ErrorBanner message={error} onRetry={() => void loadKnowledge()} onDismiss={clearError} />

        <View style={styles.searchRow}>
          <View style={styles.searchBox}>
            <Ionicons name="search" size={16} color={palette.fgMuted} />
            <TextInput
              value={search}
              onChangeText={setSearch}
              placeholder={searchPlaceholder}
              placeholderTextColor={palette.fgSubtle}
              style={styles.searchInput}
            />
            {search ? (
              <Pressable onPress={() => setSearch("")} hitSlop={6}>
                <Ionicons name="close-circle" size={16} color={palette.fgMuted} />
              </Pressable>
            ) : null}
          </View>
          <Pressable
            onPress={() => router.push("/modules/knowledge/triage")}
            style={styles.iconSquareBtn}
            hitSlop={6}
          >
            <Ionicons name="funnel-outline" size={18} color={palette.fg} />
          </Pressable>
          <Pressable
            onPress={() => setPipelineModalOpen(true)}
            style={styles.iconSquareBtn}
            hitSlop={6}
          >
            <Ionicons name="options-outline" size={18} color={palette.fg} />
          </Pressable>
        </View>

        <SegmentedControl<KnowledgeTab>
          value={tab}
          onChange={setTab}
          options={[
            { value: "NOTES", label: "Notes" },
            { value: "FOLDERS", label: "Folders" },
            { value: "TAGS", label: "Tags" },
          ]}
        />

        {loading && notes.length === 0 && folders.length === 0 ? (
          <LoadingState label="Loading Knowledge Base..." />
        ) : null}

        {tab === "NOTES" ? (
          <View style={styles.sectionStack}>
            {pinnedHubs.length > 0 && !query ? (
              <View style={styles.sectionStack}>
                <SectionLabel label="Pinned Hubs & MOCs" />
                <ScrollView
                  horizontal
                  showsHorizontalScrollIndicator={false}
                  contentContainerStyle={styles.hubStrip}
                >
                  {pinnedHubs.map((hub) => (
                    <Pressable
                      key={hub.id}
                      onPress={() => router.push(`/modules/knowledge/${hub.id}`)}
                    >
                      <Card style={styles.hubCard}>
                        <View style={styles.hubCardTop}>
                          <Ionicons
                            name={hub.icon ?? "map-outline"}
                            size={18}
                            color={palette.accent}
                          />
                          <Ionicons name="pin" size={13} color={palette.fgMuted} />
                        </View>
                        <RNText style={styles.hubCardTitle} numberOfLines={2}>
                          {hub.title}
                        </RNText>
                        <RNText style={styles.hubCardMeta} numberOfLines={1}>
                          {getFolderPath(folders, hub.folderId)}
                        </RNText>
                      </Card>
                    </Pressable>
                  ))}
                </ScrollView>
              </View>
            ) : null}

            <View style={styles.viewModeRow}>
              <ScrollView
                horizontal
                showsHorizontalScrollIndicator={false}
                contentContainerStyle={styles.filterStrip}
              >
                {(
                  [
                    { key: "CARD", icon: "albums-outline", label: "Card" },
                    { key: "LIST", icon: "list-outline", label: "List" },
                    { key: "TABLE", icon: "grid-outline", label: "Table" },
                    { key: "BOARD", icon: "easel-outline", label: "Board" },
                  ] as const
                ).map((vm) => {
                  const active = viewMode === vm.key;
                  return (
                    <Pressable
                      key={vm.key}
                      onPress={() => setViewMode(vm.key)}
                      style={[styles.viewChip, active && styles.viewChipActive]}
                    >
                      <Ionicons
                        name={vm.icon}
                        size={13}
                        color={active ? palette.invertedFg : palette.fgMuted}
                      />
                      <RNText style={[styles.viewChipText, active && styles.filterTextActive]}>
                        {vm.label}
                      </RNText>
                    </Pressable>
                  );
                })}
              </ScrollView>
            </View>

            {viewMode !== "BOARD" ? (
              <ScrollView
                horizontal
                showsHorizontalScrollIndicator={false}
                contentContainerStyle={styles.filterStrip}
              >
                <Pressable
                  onPress={() => setStatusFilter("ALL")}
                  style={[styles.filterPill, statusFilter === "ALL" && styles.filterPillActive]}
                >
                  <RNText
                    style={[styles.filterText, statusFilter === "ALL" && styles.filterTextActive]}
                  >
                    All ({notes.length})
                  </RNText>
                </Pressable>
                {stages.map((st) => {
                  const active = statusFilter === st.id;
                  const count = notes.filter((n) => n.statusId === st.id).length;
                  return (
                    <Pressable
                      key={st.id}
                      onPress={() => setStatusFilter(st.id)}
                      style={[styles.filterPill, active && styles.filterPillActive]}
                    >
                      <RNText style={[styles.filterText, active && styles.filterTextActive]}>
                        {st.label} ({count})
                      </RNText>
                    </Pressable>
                  );
                })}
                <Pressable
                  onPress={() => setPipelineModalOpen(true)}
                  style={styles.filterEditPill}
                  hitSlop={4}
                >
                  <Ionicons name="pencil-outline" size={12} color={palette.fgMuted} />
                  <RNText style={styles.filterText}>Stages</RNText>
                </Pressable>
              </ScrollView>
            ) : null}

            {query && (!ftsSearch || ftsSearch.query.toLowerCase() !== query) ? (
              <LoadingState label="Searching notes..." compact />
            ) : notes.length === 0 ? (
              <Card style={styles.emptyCard}>
                <Text variant="subtitle">Your Knowledge Base Is Empty</Text>
                <Text variant="muted">
                  Create your first note, import a `.md` file from Triage, or load sample notes to
                  explore rich Markdown, wiki-links, and transclusion.
                </Text>
                <View style={styles.emptyActions}>
                  <Button label="+ New Note" onPress={handleQuickCreate} />
                  <Button
                    label="Load Sample Notes"
                    variant="outline"
                    loading={saving}
                    onPress={() => void seedSampleKnowledge()}
                  />
                </View>
              </Card>
            ) : searchResults.length === 0 ? (
              <Card style={styles.emptyCard}>
                <Text variant="subtitle">No Matching Notes</Text>
                <Text variant="muted">Create a new note or adjust your filter.</Text>
                <Button label="+ New Note" onPress={handleQuickCreate} />
              </Card>
            ) : viewMode === "CARD" ? (
              searchResults.map(({ note, matchSource }) => (
                <NoteCard
                  key={note.id}
                  note={note}
                  folderPath={getFolderPath(folders, note.folderId)}
                  stageLabel={stageMap.get(note.statusId) ?? "Note"}
                  onPress={() => router.push(`/modules/knowledge/${note.id}`)}
                  onTogglePin={() => togglePinHub(note.id)}
                  rightAction={
                    matchSource ? (
                      <Badge
                        label={
                          matchSource === "title"
                            ? "Title"
                            : matchSource === "tag"
                              ? "#Tag"
                              : "Content"
                        }
                      />
                    ) : undefined
                  }
                />
              ))
            ) : viewMode === "LIST" ? (
              <ListGroup>
                {searchResults.map(({ note }, idx) => (
                  <ListRow
                    key={note.id}
                    label={note.title}
                    subtitle={`${getFolderPath(folders, note.folderId)} · ${stageMap.get(note.statusId) ?? "Note"}`}
                    chevron
                    isLast={idx === searchResults.length - 1}
                    left={
                      <Ionicons
                        name={note.isPinnedHub ? "pin" : "document-text-outline"}
                        size={17}
                        color={note.isPinnedHub ? palette.accent : palette.fgMuted}
                      />
                    }
                    onPress={() => router.push(`/modules/knowledge/${note.id}`)}
                  />
                ))}
              </ListGroup>
            ) : viewMode === "TABLE" ? (
              <ScrollView horizontal showsHorizontalScrollIndicator={false}>
                <View style={styles.tableWrap}>
                  <View style={styles.tableHeader}>
                    <RNText style={[styles.tableCell, styles.tableHead, { width: 170 }]}>
                      Title
                    </RNText>
                    <RNText style={[styles.tableCell, styles.tableHead, { width: 100 }]}>
                      Stage
                    </RNText>
                    <RNText style={[styles.tableCell, styles.tableHead, { width: 130 }]}>
                      Folder
                    </RNText>
                    <RNText style={[styles.tableCell, styles.tableHead, { width: 130 }]}>
                      Tags
                    </RNText>
                  </View>
                  {searchResults.map(({ note }, idx) => (
                    <Pressable
                      key={note.id}
                      onPress={() => router.push(`/modules/knowledge/${note.id}`)}
                      style={[
                        styles.tableRow,
                        idx === searchResults.length - 1 && styles.tableRowLast,
                      ]}
                    >
                      <RNText style={[styles.tableCell, styles.tableTitle]} numberOfLines={1}>
                        {note.title}
                      </RNText>
                      <RNText style={[styles.tableCell, { width: 100 }]} numberOfLines={1}>
                        {stageMap.get(note.statusId) ?? "Note"}
                      </RNText>
                      <RNText style={[styles.tableCell, { width: 130 }]} numberOfLines={1}>
                        {getFolderPath(folders, note.folderId)}
                      </RNText>
                      <RNText style={[styles.tableCell, { width: 130 }]} numberOfLines={1}>
                        {note.tags.map((t) => `#${t}`).join(" ") || "—"}
                      </RNText>
                    </Pressable>
                  ))}
                </View>
              </ScrollView>
            ) : (
              <ScrollView
                horizontal
                showsHorizontalScrollIndicator={false}
                contentContainerStyle={styles.boardRow}
              >
                {stages.map((stage, idx) => {
                  const colNotes = searchResults
                    .map((r) => r.note)
                    .filter((n) => n.statusId === stage.id);
                  const nextStage = stages[idx + 1];
                  return (
                    <View key={stage.id} style={styles.boardCol}>
                      <View style={styles.boardColHeader}>
                        <RNText style={styles.boardColTitle}>{stage.label}</RNText>
                        <Badge label={`${colNotes.length}`} />
                      </View>
                      {colNotes.length === 0 ? (
                        <Card>
                          <Text variant="caption">Empty</Text>
                        </Card>
                      ) : (
                        colNotes.map((note) => (
                          <Pressable
                            key={note.id}
                            onPress={() => router.push(`/modules/knowledge/${note.id}`)}
                          >
                            <Card style={styles.boardCard}>
                              <RNText style={styles.boardCardTitle} numberOfLines={2}>
                                {note.title}
                              </RNText>
                              <View style={styles.boardCardFoot}>
                                <RNText style={styles.boardCardMeta} numberOfLines={1}>
                                  {getFolderPath(folders, note.folderId)}
                                </RNText>
                                {nextStage ? (
                                  <Pressable
                                    onPress={() => updateNote(note.id, { statusId: nextStage.id })}
                                    style={styles.boardMoveBtn}
                                    hitSlop={6}
                                  >
                                    <RNText style={styles.boardMoveText}>→</RNText>
                                  </Pressable>
                                ) : null}
                              </View>
                            </Card>
                          </Pressable>
                        ))
                      )}
                    </View>
                  );
                })}
              </ScrollView>
            )}
          </View>
        ) : null}

        {tab === "FOLDERS" ? (
          <View style={styles.sectionStack}>
            <View style={styles.rowBetween}>
              <SectionLabel label="Folders" />
              <Button label="+ Folder" size="sm" onPress={() => setFolderModalOpen(true)} />
            </View>

            <ListGroup>
              {rootFolders.map((folder) => {
                const subCount = folders.filter((f) => f.parentId === folder.id).length;
                const subtreeIds = getDescendantFolderIds(folders, folder.id);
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
                  <ListRow
                    key={folder.id}
                    label={folder.name}
                    subtitle={subtitleParts.join(" · ")}
                    chevron
                    left={<Ionicons name={folder.icon} size={18} color={palette.fg} />}
                    onPress={() => router.push(`/modules/knowledge/folder/${folder.id}`)}
                  />
                );
              })}
              <ListRow
                label="Unfiled (Root)"
                subtitle={`${unfiledCount} ${unfiledCount === 1 ? "note" : "notes"}`}
                chevron
                isLast
                left={<Ionicons name="document-outline" size={18} color={palette.fgMuted} />}
                onPress={() => router.push("/modules/knowledge/folder/unfiled")}
              />
            </ListGroup>
          </View>
        ) : null}

        {tab === "TAGS" ? (
          <View style={styles.sectionStack}>
            <SectionLabel label="Tags" />
            {filteredTags.length === 0 ? (
              <Card>
                <Text variant="muted">
                  {query ? "No matching tags." : "No tags yet. Add #tags inside any note."}
                </Text>
              </Card>
            ) : (
              <ListGroup>
                {filteredTags.map(({ tag, count }, idx) => (
                  <ListRow
                    key={tag}
                    label={`#${tag}`}
                    value={`${count} ${count === 1 ? "note" : "notes"}`}
                    chevron
                    isLast={idx === filteredTags.length - 1}
                    left={<Ionicons name="pricetag-outline" size={17} color={palette.fgMuted} />}
                    onPress={() => router.push(`/modules/knowledge/tag/${encodeURIComponent(tag)}`)}
                  />
                ))}
              </ListGroup>
            )}
          </View>
        ) : null}
      </View>

      <FolderFormModal
        visible={folderModalOpen}
        editingFolder={null}
        defaultParentId={null}
        folders={folders}
        onClose={() => setFolderModalOpen(false)}
        onSave={(values) => {
          createFolder(values);
        }}
      />

      <PipelineSettingsModal
        visible={pipelineModalOpen}
        stages={stages}
        notes={notes}
        onClose={() => setPipelineModalOpen(false)}
        onAddStage={addStage}
        onRenameStage={renameStage}
        onMoveStage={moveStage}
        onDeleteStage={deleteStage}
      />
    </Screen>
  );
}

const createStyles = (palette: ThemePalette) =>
  StyleSheet.create({
    flex: { flex: 1 },
    container: { gap: 14 },
    heroAddBtn: {
      width: 34,
      height: 34,
      borderRadius: 17,
      backgroundColor: palette.invertedFg,
      alignItems: "center",
      justifyContent: "center",
    },
    bentoRow: { flexDirection: "row", gap: 10 },
    bentoCard: { padding: 13, gap: 6 },
    bentoTop: { flexDirection: "row", alignItems: "center", justifyContent: "space-between" },
    bentoTitle: { fontSize: 14, fontWeight: "700", color: palette.fg },
    bentoSub: { fontSize: 11.5, color: palette.fgMuted, ...TABULAR_NUMS },
    searchRow: { flexDirection: "row", alignItems: "center", gap: 8 },
    searchBox: {
      flex: 1,
      flexDirection: "row",
      alignItems: "center",
      gap: 8,
      height: 40,
      paddingHorizontal: 12,
      borderRadius: 12,
      borderWidth: 1,
      borderColor: palette.border,
      backgroundColor: palette.surface,
    },
    searchInput: { flex: 1, fontSize: 14, color: palette.fg },
    iconSquareBtn: {
      width: 40,
      height: 40,
      borderRadius: 12,
      borderWidth: 1,
      borderColor: palette.border,
      backgroundColor: palette.surface,
      alignItems: "center",
      justifyContent: "center",
    },
    sectionStack: { gap: 12 },
    rowBetween: {
      flexDirection: "row",
      alignItems: "center",
      justifyContent: "space-between",
      gap: 8,
    },
    hubStrip: { gap: 10, paddingRight: 4 },
    hubCard: { width: 174, padding: 14, gap: 8 },
    hubCardTop: { flexDirection: "row", alignItems: "center", justifyContent: "space-between" },
    hubCardTitle: { fontSize: 14.5, fontWeight: "700", color: palette.fg, lineHeight: 19 },
    hubCardMeta: { fontSize: 11.5, color: palette.fgMuted },
    viewModeRow: { marginBottom: -4 },
    viewChip: {
      flexDirection: "row",
      alignItems: "center",
      gap: 5,
      paddingHorizontal: 10,
      paddingVertical: 6,
      borderRadius: 9,
      borderWidth: 1,
      borderColor: palette.border,
      backgroundColor: palette.surfaceAlt,
    },
    viewChipActive: { backgroundColor: palette.invertedBg, borderColor: palette.invertedBg },
    viewChipText: { fontSize: 12, fontWeight: "600", color: palette.fgMuted },
    filterStrip: { gap: 8, paddingVertical: 2 },
    filterPill: {
      paddingHorizontal: 12,
      paddingVertical: 7,
      borderRadius: 999,
      borderWidth: 1,
      borderColor: palette.border,
      backgroundColor: palette.surface,
    },
    filterEditPill: {
      flexDirection: "row",
      alignItems: "center",
      gap: 5,
      paddingHorizontal: 11,
      paddingVertical: 7,
      borderRadius: 999,
      borderWidth: 1,
      borderStyle: "dashed",
      borderColor: palette.borderStrong,
      backgroundColor: palette.surface,
    },
    filterPillActive: { backgroundColor: palette.invertedBg, borderColor: palette.invertedBg },
    filterText: {
      fontSize: 12.5,
      fontWeight: "600",
      color: palette.fgMuted,
      ...TABULAR_NUMS,
    },
    filterTextActive: { color: palette.invertedFg },
    emptyCard: { gap: 10, alignItems: "flex-start" },
    emptyActions: { flexDirection: "row", flexWrap: "wrap", gap: 8 },
    tableWrap: {
      borderWidth: 1,
      borderColor: palette.border,
      borderRadius: 12,
      overflow: "hidden",
      backgroundColor: palette.surface,
    },
    tableHeader: {
      flexDirection: "row",
      backgroundColor: palette.surfaceAlt,
      borderBottomWidth: 1,
      borderBottomColor: palette.border,
    },
    tableRow: {
      flexDirection: "row",
      borderBottomWidth: StyleSheet.hairlineWidth,
      borderBottomColor: palette.border,
    },
    tableRowLast: { borderBottomWidth: 0 },
    tableCell: {
      paddingHorizontal: 10,
      paddingVertical: 9,
      fontSize: 12.5,
      color: palette.fgMuted,
    },
    tableHead: { fontWeight: "700", color: palette.fg },
    tableTitle: { width: 170, fontWeight: "700", color: palette.fg },
    boardRow: { gap: 10, paddingRight: 8 },
    boardCol: { width: 224, gap: 8 },
    boardColHeader: { flexDirection: "row", alignItems: "center", justifyContent: "space-between" },
    boardColTitle: { fontSize: 13.5, fontWeight: "700", color: palette.fg },
    boardCard: { padding: 12, gap: 8 },
    boardCardTitle: { fontSize: 13.5, fontWeight: "700", color: palette.fg },
    boardCardFoot: {
      flexDirection: "row",
      alignItems: "center",
      justifyContent: "space-between",
      gap: 6,
    },
    boardCardMeta: { fontSize: 11.5, color: palette.fgMuted, flex: 1 },
    boardMoveBtn: {
      paddingHorizontal: 8,
      paddingVertical: 3,
      borderRadius: 6,
      backgroundColor: palette.surfaceAlt,
      borderWidth: 1,
      borderColor: palette.borderStrong,
    },
    boardMoveText: { fontSize: 12, fontWeight: "700", color: palette.fg },
  });
