import { Ionicons } from "@expo/vector-icons";
import { toDateString } from "@spine/core";
import { useRouter } from "expo-router";
import { useEffect, useMemo, useState } from "react";
import { Pressable, Text as RNText, ScrollView, StyleSheet, TextInput, View } from "react-native";
import { BOTTOM_DOCK_CLEARANCE } from "../../components/bottom-tab-bar";
import {
  CellText,
  ChipRow,
  type DataColumn,
  DataTable,
  HudCard,
  HudEmpty,
  HudHero,
  ProgressBar,
  type TableDensity,
  type TableSort,
} from "../../components/hud";
import { FolderFormModal } from "../../components/knowledge/folder-form-modal";
import { NoteCard } from "../../components/knowledge/note-card";
import { PipelineSettingsModal } from "../../components/knowledge/pipeline-settings-modal";
import { Screen, SectionLabel, SegmentedControl } from "../../components/primitives";
import { Badge, Button, ErrorBanner, LoadingState } from "../../components/ui";
import {
  type KnowledgeNote,
  getDescendantFolderIds,
  getFolderPath,
  getTagCounts,
  resolveNoteSearchResults,
  useKnowledgeStore,
} from "../../state/knowledge-store";
import { useXpStore } from "../../state/xp-store";
import { MONO_FONT, TABULAR_NUMS, useThemePalette, useThemedStyles } from "../../theme/bw";
import { getModuleAccent } from "../../theme/module-accents";
import type { ThemePalette } from "../../theme/themes";

type KnowledgeTab = "NOTES" | "FOLDERS" | "TAGS";
type NotesViewMode = "CARD" | "LIST" | "TABLE" | "BOARD";

interface TagRowItem {
  tag: string;
  count: number;
}

export function KnowledgeScreen() {
  const palette = useThemePalette();
  const styles = useThemedStyles(createStyles);
  const router = useRouter();
  const knowledgeAccent = getModuleAccent("knowledge", palette.isDark);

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

  const { summary: xpSummary, loadXp } = useXpStore();

  const [tab, setTab] = useState<KnowledgeTab>("NOTES");
  const [viewMode, setViewMode] = useState<NotesViewMode>("CARD");
  const [search, setSearch] = useState("");
  const [statusFilter, setStatusFilter] = useState<string>("ALL");
  const [folderModalOpen, setFolderModalOpen] = useState(false);
  const [pipelineModalOpen, setPipelineModalOpen] = useState(false);
  const [ftsSearch, setFtsSearch] = useState<{ query: string; notes: KnowledgeNote[] } | null>(
    null,
  );
  const [tableDensity, setTableDensity] = useState<TableDensity>("comfortable");
  const [noteSort, setNoteSort] = useState<TableSort>({ key: "updated", dir: "desc" });
  const [tagSort, setTagSort] = useState<TableSort>({ key: "count", dir: "desc" });

  useEffect(() => {
    void loadXp();
  }, [loadXp]);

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

  const sortedTableNotes = useMemo(() => {
    const list = searchResults.map((r) => r.note);
    list.sort((a, b) => {
      let cmp = 0;
      if (noteSort.key === "title") {
        cmp = a.title.localeCompare(b.title);
      } else if (noteSort.key === "stage") {
        cmp = (stageMap.get(a.statusId) ?? "").localeCompare(stageMap.get(b.statusId) ?? "");
      } else if (noteSort.key === "folder") {
        cmp = getFolderPath(folders, a.folderId).localeCompare(getFolderPath(folders, b.folderId));
      } else {
        cmp = a.updatedAtMs - b.updatedAtMs;
      }
      return noteSort.dir === "asc" ? cmp : -cmp;
    });
    return list;
  }, [searchResults, noteSort, stageMap, folders]);

  const rootFolders = useMemo(() => {
    return folders
      .filter((f) => f.parentId === null)
      .filter((f) => !query || f.name.toLowerCase().includes(query))
      .sort((a, b) => a.sortOrder - b.sortOrder || a.name.localeCompare(b.name));
  }, [folders, query]);

  const filteredTags = useMemo(() => {
    const base = query
      ? tagCounts.filter((t) => t.tag.toLowerCase().includes(query))
      : [...tagCounts];
    base.sort((a, b) => {
      const cmp = tagSort.key === "tag" ? a.tag.localeCompare(b.tag) : a.count - b.count;
      return tagSort.dir === "asc" ? cmp : -cmp;
    });
    return base;
  }, [tagCounts, query, tagSort]);

  const unfiledCount = useMemo(() => notes.filter((n) => n.folderId === null).length, [notes]);
  const unreadBookmarks = useMemo(
    () => bookmarks.filter((b) => b.status !== "DONE").length,
    [bookmarks],
  );
  const doneBookmarksPct = useMemo(() => {
    if (bookmarks.length === 0) return 0;
    return Math.round(((bookmarks.length - unreadBookmarks) / bookmarks.length) * 100);
  }, [bookmarks.length, unreadBookmarks]);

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

  const stageFilterOptions = useMemo(
    () => [
      { value: "ALL", label: `All (${notes.length})` },
      ...stages.map((st) => ({
        value: st.id,
        label: `${st.label} (${notes.filter((n) => n.statusId === st.id).length})`,
      })),
    ],
    [stages, notes],
  );

  const noteColumns = useMemo<DataColumn<KnowledgeNote>[]>(
    () => [
      {
        key: "title",
        label: "Title",
        sortable: true,
        render: (row) => <CellText>{row.title}</CellText>,
      },
      {
        key: "stage",
        label: "Stage",
        width: 84,
        sortable: true,
        render: (row) => <CellText muted>{stageMap.get(row.statusId) ?? "Note"}</CellText>,
      },
      {
        key: "folder",
        label: "Folder",
        width: 96,
        sortable: true,
        render: (row) => <CellText muted>{getFolderPath(folders, row.folderId)}</CellText>,
      },
      {
        key: "updated",
        label: "Tags",
        width: 64,
        align: "right",
        sortable: true,
        render: (row) => (
          <CellText mono muted>
            {row.tags.length > 0 ? `#${row.tags.length}` : "—"}
          </CellText>
        ),
      },
    ],
    [stageMap, folders],
  );

  const tagColumns = useMemo<DataColumn<TagRowItem>[]>(
    () => [
      {
        key: "tag",
        label: "Tag",
        sortable: true,
        render: (row) => <CellText color={knowledgeAccent.fg}>#{row.tag}</CellText>,
      },
      {
        key: "count",
        label: "Notes",
        width: 90,
        align: "right",
        sortable: true,
        render: (row) => (
          <CellText mono>
            {row.count} {row.count === 1 ? "note" : "notes"}
          </CellText>
        ),
      },
    ],
    [knowledgeAccent.fg],
  );

  return (
    <Screen
      contentStyle={{ paddingBottom: BOTTOM_DOCK_CLEARANCE }}
      refreshing={loading}
      onRefresh={loadKnowledge}
    >
      <View style={styles.container}>
        <HudHero
          kicker="Knowledge Base"
          title={`${notes.length} Notes · ${folders.length} Folders`}
          summary={xpSummary}
          accent={knowledgeAccent.fg}
          right={
            <Pressable
              onPress={handleQuickCreate}
              style={[styles.heroAddBtn, { backgroundColor: knowledgeAccent.fg }]}
              hitSlop={8}
              accessibilityLabel="Create note"
            >
              <Ionicons name="add" size={20} color={palette.accentFg} />
            </Pressable>
          }
          stats={[
            { label: "Pinned Hubs", value: `${pinnedHubs.length}`, color: knowledgeAccent.fg },
            { label: "Folders", value: `${folders.length}` },
            { label: "Tags", value: `${tagCounts.length}` },
          ]}
        />

        <View style={styles.bentoRow}>
          <HudCard
            accent={knowledgeAccent.fg}
            onPress={() => router.push("/modules/knowledge/bookmarks")}
            style={styles.bentoCard}
          >
            <View style={styles.bentoTop}>
              <Ionicons name="bookmark-outline" size={18} color={knowledgeAccent.fg} />
              <Badge
                label={`${unreadBookmarks}`}
                tone={unreadBookmarks > 0 ? "accent" : "default"}
              />
            </View>
            <RNText style={styles.bentoTitle}>Reading Queue</RNText>
            <RNText style={styles.bentoSub}>{bookmarks.length} saved · highlights & cards</RNText>
            <ProgressBar pct={doneBookmarksPct} color={knowledgeAccent.fg} height={5} />
          </HudCard>

          <HudCard
            accent={todayJournaled ? palette.success : knowledgeAccent.fg}
            onPress={() => router.push("/modules/knowledge/journal")}
            style={styles.bentoCard}
          >
            <View style={styles.bentoTop}>
              <Ionicons
                name="journal-outline"
                size={18}
                color={todayJournaled ? palette.success : knowledgeAccent.fg}
              />
              <Badge
                label={todayJournaled ? "Logged" : "Today"}
                tone={todayJournaled ? "success" : "accent"}
              />
            </View>
            <RNText style={styles.bentoTitle}>Daily Journal</RNText>
            <RNText style={styles.bentoSub}>{journalEntries.length} entries · encrypted</RNText>
          </HudCard>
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
            accessibilityLabel="Triage and Import"
          >
            <Ionicons name="funnel-outline" size={18} color={palette.fg} />
          </Pressable>
          <Pressable
            onPress={() => setPipelineModalOpen(true)}
            style={styles.iconSquareBtn}
            hitSlop={6}
            accessibilityLabel="Pipeline settings"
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
                    <HudCard
                      key={hub.id}
                      accent={knowledgeAccent.fg}
                      onPress={() => router.push(`/modules/knowledge/${hub.id}`)}
                      style={styles.hubCard}
                    >
                      <View style={styles.hubCardTop}>
                        <Ionicons
                          name={hub.icon ?? "map-outline"}
                          size={18}
                          color={knowledgeAccent.fg}
                        />
                        <Ionicons name="pin" size={13} color={knowledgeAccent.fg} />
                      </View>
                      <RNText style={styles.hubCardTitle} numberOfLines={2}>
                        {hub.title}
                      </RNText>
                      <RNText style={styles.hubCardMeta} numberOfLines={1}>
                        {getFolderPath(folders, hub.folderId)}
                      </RNText>
                    </HudCard>
                  ))}
                </ScrollView>
              </View>
            ) : null}

            <View style={styles.filterGroup}>
              <ChipRow<NotesViewMode>
                value={viewMode}
                onChange={setViewMode}
                accent={knowledgeAccent.fg}
                options={[
                  { value: "CARD", label: "Cards" },
                  { value: "LIST", label: "Compact" },
                  { value: "TABLE", label: "Table" },
                  { value: "BOARD", label: "Board" },
                ]}
              />

              {viewMode !== "BOARD" ? (
                <ChipRow<string>
                  value={statusFilter}
                  onChange={setStatusFilter}
                  accent={knowledgeAccent.fg}
                  options={stageFilterOptions}
                />
              ) : null}
            </View>

            {query && (!ftsSearch || ftsSearch.query.toLowerCase() !== query) ? (
              <LoadingState label="Searching notes..." compact />
            ) : notes.length === 0 ? (
              <HudEmpty
                icon="library-outline"
                title="Your Knowledge Base Is Empty"
                hint="Create your first note, import Markdown from Triage, or load sample notes."
                action={
                  <View style={styles.emptyActions}>
                    <Button label="+ New Note" variant="accent" onPress={handleQuickCreate} />
                    <Button
                      label="Load Sample Notes"
                      variant="outline"
                      loading={saving}
                      onPress={() => void seedSampleKnowledge()}
                    />
                  </View>
                }
              />
            ) : searchResults.length === 0 ? (
              <HudEmpty
                icon="search-outline"
                title="No Matching Notes"
                hint="Create a new note or adjust your search or stage filter."
                action={<Button label="+ New Note" variant="accent" onPress={handleQuickCreate} />}
              />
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
              searchResults.map(({ note }) => (
                <HudCard
                  key={note.id}
                  accent={note.isPinnedHub ? knowledgeAccent.fg : palette.borderStrong}
                  onPress={() => router.push(`/modules/knowledge/${note.id}`)}
                  style={styles.compactRow}
                >
                  <View style={styles.compactLeft}>
                    <Ionicons
                      name={note.isPinnedHub ? "pin" : "document-text-outline"}
                      size={17}
                      color={note.isPinnedHub ? knowledgeAccent.fg : palette.fgMuted}
                    />
                    <View style={styles.flex}>
                      <RNText style={styles.compactTitle} numberOfLines={1}>
                        {note.title}
                      </RNText>
                      <RNText style={styles.compactSub} numberOfLines={1}>
                        {getFolderPath(folders, note.folderId)} ·{" "}
                        {stageMap.get(note.statusId) ?? "Note"}
                      </RNText>
                    </View>
                    <Ionicons name="chevron-forward" size={16} color={palette.fgSubtle} />
                  </View>
                </HudCard>
              ))
            ) : viewMode === "TABLE" ? (
              <DataTable
                title="Notes Index"
                rows={sortedTableNotes}
                columns={noteColumns}
                rowKey={(n) => n.id}
                density={tableDensity}
                onDensityChange={setTableDensity}
                sort={noteSort}
                onSortChange={setNoteSort}
                onRowPress={(n) => router.push(`/modules/knowledge/${n.id}`)}
                emptyLabel="No matching notes."
              />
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
                        <HudCard>
                          <RNText style={styles.boardEmptyText}>Empty</RNText>
                        </HudCard>
                      ) : (
                        colNotes.map((note) => (
                          <HudCard
                            key={note.id}
                            accent={knowledgeAccent.fg}
                            onPress={() => router.push(`/modules/knowledge/${note.id}`)}
                            style={styles.boardCard}
                          >
                            <RNText style={styles.boardCardTitle} numberOfLines={2}>
                              {note.title}
                            </RNText>
                            <View style={styles.boardCardFoot}>
                              <RNText style={styles.boardCardMeta} numberOfLines={1}>
                                {getFolderPath(folders, note.folderId)}
                              </RNText>
                              {nextStage ? (
                                <Pressable
                                  onPress={(e) => {
                                    e.stopPropagation();
                                    updateNote(note.id, { statusId: nextStage.id });
                                  }}
                                  style={[
                                    styles.boardMoveBtn,
                                    { borderColor: knowledgeAccent.border },
                                  ]}
                                  hitSlop={6}
                                >
                                  <RNText
                                    style={[styles.boardMoveText, { color: knowledgeAccent.fg }]}
                                  >
                                    →
                                  </RNText>
                                </Pressable>
                              ) : null}
                            </View>
                          </HudCard>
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
              <SectionLabel label={`Folders (${rootFolders.length})`} />
              <Button
                label="+ Folder"
                size="sm"
                variant="accent"
                onPress={() => setFolderModalOpen(true)}
              />
            </View>

            {rootFolders.map((folder) => {
              const subCount = folders.filter((f) => f.parentId === folder.id).length;
              const subtreeIds = getDescendantFolderIds(folders, folder.id);
              const noteCount = notes.filter(
                (n) => n.folderId !== null && subtreeIds.has(n.folderId),
              ).length;
              const sharePct = notes.length > 0 ? Math.round((noteCount / notes.length) * 100) : 0;
              const subtitleParts = [
                subCount > 0 ? `${subCount} ${subCount === 1 ? "subfolder" : "subfolders"}` : null,
                `${noteCount} ${noteCount === 1 ? "note" : "notes"}`,
              ].filter(Boolean);

              return (
                <HudCard
                  key={folder.id}
                  accent={knowledgeAccent.fg}
                  onPress={() => router.push(`/modules/knowledge/folder/${folder.id}`)}
                  style={styles.folderCard}
                >
                  <View style={styles.folderTopRow}>
                    <View
                      style={[
                        styles.folderIconBox,
                        {
                          backgroundColor: knowledgeAccent.bg,
                          borderColor: knowledgeAccent.border,
                        },
                      ]}
                    >
                      <Ionicons name={folder.icon} size={18} color={knowledgeAccent.fg} />
                    </View>
                    <View style={styles.flex}>
                      <RNText style={styles.folderName} numberOfLines={1}>
                        {folder.name}
                      </RNText>
                      <RNText style={styles.folderSub} numberOfLines={1}>
                        {subtitleParts.join(" · ")}
                      </RNText>
                    </View>
                    <Badge label={`${noteCount}`} />
                    <Ionicons name="chevron-forward" size={16} color={palette.fgSubtle} />
                  </View>
                  <ProgressBar pct={sharePct} color={knowledgeAccent.fg} height={4} />
                </HudCard>
              );
            })}

            <HudCard
              accent={palette.borderStrong}
              onPress={() => router.push("/modules/knowledge/folder/unfiled")}
              style={styles.folderCard}
            >
              <View style={styles.folderTopRow}>
                <View style={styles.folderIconBoxMuted}>
                  <Ionicons name="document-outline" size={18} color={palette.fgMuted} />
                </View>
                <View style={styles.flex}>
                  <RNText style={styles.folderName} numberOfLines={1}>
                    Unfiled (Root)
                  </RNText>
                  <RNText style={styles.folderSub} numberOfLines={1}>
                    {unfiledCount} {unfiledCount === 1 ? "note" : "notes"} without folder
                  </RNText>
                </View>
                <Badge label={`${unfiledCount}`} />
                <Ionicons name="chevron-forward" size={16} color={palette.fgSubtle} />
              </View>
            </HudCard>
          </View>
        ) : null}

        {tab === "TAGS" ? (
          <View style={styles.sectionStack}>
            <SectionLabel label={`Tags (${filteredTags.length})`} />
            {filteredTags.length === 0 ? (
              <HudEmpty
                icon="pricetag-outline"
                title={query ? "No Matching Tags" : "No Tags Yet"}
                hint={
                  query
                    ? "Try a different tag filter."
                    : "Add #tags inside any note to index them here."
                }
              />
            ) : (
              <DataTable
                title="Tag Index"
                rows={filteredTags}
                columns={tagColumns}
                rowKey={(t) => t.tag}
                density={tableDensity}
                onDensityChange={setTableDensity}
                sort={tagSort}
                onSortChange={setTagSort}
                onRowPress={(t) =>
                  router.push(`/modules/knowledge/tag/${encodeURIComponent(t.tag)}`)
                }
              />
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
      width: 36,
      height: 36,
      borderRadius: 18,
      alignItems: "center",
      justifyContent: "center",
    },
    bentoRow: { flexDirection: "row", gap: 10 },
    bentoCard: { flex: 1, paddingVertical: 14, paddingRight: 14, gap: 6 },
    bentoTop: { flexDirection: "row", alignItems: "center", justifyContent: "space-between" },
    bentoTitle: { fontSize: 14.5, fontWeight: "800", color: palette.fg },
    bentoSub: { fontSize: 11.5, color: palette.fgMuted, ...TABULAR_NUMS },
    searchRow: { flexDirection: "row", alignItems: "center", gap: 8 },
    searchBox: {
      flex: 1,
      flexDirection: "row",
      alignItems: "center",
      gap: 8,
      height: 42,
      paddingHorizontal: 12,
      borderRadius: 14,
      borderWidth: 1,
      borderColor: palette.border,
      backgroundColor: palette.surface,
    },
    searchInput: { flex: 1, fontSize: 14, color: palette.fg },
    iconSquareBtn: {
      width: 42,
      height: 42,
      borderRadius: 14,
      borderWidth: 1,
      borderColor: palette.border,
      backgroundColor: palette.surface,
      alignItems: "center",
      justifyContent: "center",
    },
    sectionStack: { gap: 12 },
    filterGroup: { gap: 8 },
    rowBetween: {
      flexDirection: "row",
      alignItems: "center",
      justifyContent: "space-between",
      gap: 8,
    },
    hubStrip: { gap: 10, paddingRight: 4 },
    hubCard: { width: 176, paddingVertical: 14, paddingRight: 14, gap: 8 },
    hubCardTop: { flexDirection: "row", alignItems: "center", justifyContent: "space-between" },
    hubCardTitle: { fontSize: 14.5, fontWeight: "800", color: palette.fg, lineHeight: 19 },
    hubCardMeta: { fontFamily: MONO_FONT, fontSize: 11, color: palette.fgMuted },
    emptyActions: { flexDirection: "row", flexWrap: "wrap", gap: 8, justifyContent: "center" },
    compactRow: { paddingVertical: 12, paddingRight: 14 },
    compactLeft: { flexDirection: "row", alignItems: "center", gap: 12 },
    compactTitle: { fontSize: 14.5, fontWeight: "700", color: palette.fg },
    compactSub: { fontFamily: MONO_FONT, fontSize: 11, color: palette.fgMuted },
    boardRow: { gap: 10, paddingRight: 8 },
    boardCol: { width: 224, gap: 8 },
    boardColHeader: { flexDirection: "row", alignItems: "center", justifyContent: "space-between" },
    boardColTitle: { fontSize: 13.5, fontWeight: "800", color: palette.fg },
    boardEmptyText: { fontSize: 12.5, color: palette.fgMuted },
    boardCard: { paddingVertical: 12, paddingRight: 12, gap: 8 },
    boardCardTitle: { fontSize: 13.5, fontWeight: "800", color: palette.fg },
    boardCardFoot: {
      flexDirection: "row",
      alignItems: "center",
      justifyContent: "space-between",
      gap: 6,
    },
    boardCardMeta: { fontFamily: MONO_FONT, fontSize: 11, color: palette.fgMuted, flex: 1 },
    boardMoveBtn: {
      paddingHorizontal: 8,
      paddingVertical: 3,
      borderRadius: 8,
      backgroundColor: palette.bgSecondary,
      borderWidth: 1,
    },
    boardMoveText: { fontSize: 12, fontWeight: "800" },
    folderCard: { paddingVertical: 14, paddingRight: 14, gap: 10 },
    folderTopRow: { flexDirection: "row", alignItems: "center", gap: 12 },
    folderIconBox: {
      width: 38,
      height: 38,
      borderRadius: 12,
      borderWidth: 1,
      alignItems: "center",
      justifyContent: "center",
    },
    folderIconBoxMuted: {
      width: 38,
      height: 38,
      borderRadius: 12,
      borderWidth: 1,
      borderColor: palette.border,
      backgroundColor: palette.bgSecondary,
      alignItems: "center",
      justifyContent: "center",
    },
    folderName: { fontSize: 15, fontWeight: "800", color: palette.fg },
    folderSub: { fontSize: 12, color: palette.fgMuted, ...TABULAR_NUMS },
  });
