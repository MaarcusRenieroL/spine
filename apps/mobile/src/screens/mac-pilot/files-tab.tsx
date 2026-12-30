import { Ionicons } from "@expo/vector-icons";
import { ResizeMode, Video } from "expo-av";
import * as FileSystem from "expo-file-system";
import * as Linking from "expo-linking";
import * as Sharing from "expo-sharing";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  ActivityIndicator,
  BackHandler,
  Image,
  Pressable,
  RefreshControl,
  ScrollView,
  StyleSheet,
  Text,
  View,
} from "react-native";
import {
  BottomSheet,
  CellText,
  ChipRow,
  type DataColumn,
  DataTable,
  HudEmpty,
  type TableDensity,
  type TableSort,
} from "../../components/hud";
import { ListGroup, ListRow } from "../../components/primitives";
import { Badge, Button, ErrorBanner, Input, LoadingState } from "../../components/ui";
import { authenticateBiometric } from "../../lib/biometrics";
import { macPilotApi } from "../../lib/mac-pilot/api";
import { popFolderHistory, pushFolderHistory } from "../../lib/mac-pilot/files-history";
import type { FileEntry } from "../../lib/mac-pilot/types";
import { useMacPilotStore } from "../../state/mac-pilot-store";
import { MONO_FONT, TABULAR_NUMS, useThemePalette, useThemedStyles } from "../../theme/bw";
import { getModuleAccent } from "../../theme/module-accents";
import type { ThemePalette } from "../../theme/themes";

const QUICK_ROOTS: ReadonlyArray<{ id: string; label: string; dir?: string }> = [
  { id: "roots", label: "Roots" },
  { id: "desktop", label: "Desktop", dir: "~/Desktop" },
  { id: "projects", label: "Projects", dir: "~/Desktop/projects" },
  { id: "downloads", label: "Downloads", dir: "~/Downloads" },
  { id: "movies", label: "Movies", dir: "~/Movies" },
];

function iconForEntry(entry: FileEntry): keyof typeof Ionicons.glyphMap {
  if (entry.isDir) return "folder-outline";
  if (entry.isSensitive) return "lock-closed-outline";
  if (entry.mimeType.startsWith("video/")) return "videocam-outline";
  if (entry.mimeType.startsWith("audio/")) return "musical-notes-outline";
  return "document-text-outline";
}

function formatFileSize(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  if (bytes < 1024 * 1024 * 1024) return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
  return `${(bytes / (1024 * 1024 * 1024)).toFixed(2)} GB`;
}

export function FilesTab({
  onOpenDaemon,
  onCanGoBackChange,
}: {
  onOpenDaemon: () => void;
  onCanGoBackChange?: (state: { canGoBack: boolean; goBack: () => void }) => void;
}) {
  const styles = useThemedStyles(createStyles);
  const palette = useThemePalette();
  const daemonUrl = useMacPilotStore((s) => s.daemonUrl);
  const [query, setQuery] = useState("");
  const [currentDir, setCurrentDir] = useState("roots");
  const [historyStack, setHistoryStack] = useState<string[]>([]);
  const currentDirRef = useRef("roots");
  const historyRef = useRef<string[]>([]);
  const [activeQuickRoot, setActiveQuickRoot] = useState("roots");

  const updateCurrentDir = useCallback((dir: string) => {
    currentDirRef.current = dir;
    setCurrentDir(dir);
  }, []);

  const updateHistoryStack = useCallback((nextStack: string[]) => {
    historyRef.current = nextStack;
    setHistoryStack(nextStack);
  }, []);
  const [entries, setEntries] = useState<FileEntry[]>([]);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [playingEntry, setPlayingEntry] = useState<{
    entry: FileEntry;
    url: string;
    textContent?: string;
  } | null>(null);
  const [downloadingPath, setDownloadingPath] = useState<string | null>(null);
  const [viewMode, setViewMode] = useState<"list" | "table">("list");
  const [density, setDensity] = useState<TableDensity>("compact");
  const [sort, setSort] = useState<TableSort>({ key: "name", dir: "asc" });
  const macAccent = getModuleAccent("mac-pilot", palette.isDark).fg;

  const loadBrowse = useCallback(
    async (dir?: string, isRefresh = false) => {
      if (!daemonUrl) {
        setEntries([]);
        setError(null);
        setLoading(false);
        setRefreshing(false);
        return;
      }
      if (isRefresh) {
        setRefreshing(true);
      } else {
        setLoading(true);
      }
      setError(null);
      try {
        const res = await macPilotApi.browseFiles(dir);
        updateCurrentDir(res.currentDir);
        setEntries(res.entries);
      } catch (err) {
        setError(err instanceof Error ? err.message : "Failed to browse files");
      } finally {
        setLoading(false);
        setRefreshing(false);
      }
    },
    [daemonUrl, updateCurrentDir],
  );

  useEffect(() => {
    void loadBrowse();
  }, [loadBrowse]);

  const navigateToDir = useCallback(
    async (nextDir?: string, pushHistory = true) => {
      if (pushHistory) {
        updateHistoryStack(pushFolderHistory(historyRef.current, currentDirRef.current, nextDir));
      }
      await loadBrowse(nextDir);
    },
    [loadBrowse, updateHistoryStack],
  );

  const goBackFolder = useCallback(() => {
    const res = popFolderHistory(historyRef.current, currentDirRef.current);
    if (!res.handled) return false;
    updateHistoryStack(res.nextStack);
    setActiveQuickRoot(res.isRoots ? "roots" : "");
    void loadBrowse(res.targetDir);
    return true;
  }, [loadBrowse, updateHistoryStack]);

  const canGoBack = historyStack.length > 0;

  useEffect(() => {
    onCanGoBackChange?.({
      canGoBack,
      goBack: () => {
        void goBackFolder();
      },
    });
  }, [canGoBack, goBackFolder, onCanGoBackChange]);

  useEffect(() => {
    const sub = BackHandler.addEventListener("hardwareBackPress", () => goBackFolder());
    return () => sub.remove();
  }, [goBackFolder]);

  const runSearch = async () => {
    if (!query.trim()) {
      setActiveQuickRoot("roots");
      updateHistoryStack([]);
      await loadBrowse();
      return;
    }
    setLoading(true);
    setError(null);
    try {
      const res = await macPilotApi.searchFiles(query.trim());
      updateHistoryStack(
        pushFolderHistory(historyRef.current, currentDirRef.current, `search: ${res.query}`),
      );
      updateCurrentDir(`search: ${res.query}`);
      setActiveQuickRoot("");
      setEntries(res.files);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Search failed");
    } finally {
      setLoading(false);
    }
  };

  const shareOrDownload = async (entry: FileEntry, urlOverride?: string) => {
    setError(null);
    setDownloadingPath(entry.path);
    try {
      const url = urlOverride ?? (await macPilotApi.getStreamUrl(entry.path));
      const dest = `${FileSystem.cacheDirectory ?? ""}${entry.name.replace(/[^a-zA-Z0-9._-]/g, "_")}`;
      const dl = await FileSystem.downloadAsync(url, dest);
      if (await Sharing.isAvailableAsync()) {
        await Sharing.shareAsync(dl.uri, { mimeType: entry.mimeType });
      } else {
        await Linking.openURL(url);
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : "Download or share failed");
    } finally {
      setDownloadingPath(null);
    }
  };

  const handleOpenEntry = async (entry: FileEntry) => {
    if (entry.isDir) {
      setActiveQuickRoot("");
      await navigateToDir(entry.path, true);
      return;
    }
    try {
      if (entry.isSensitive) {
        const auth = await authenticateBiometric(`Unlock sensitive file ${entry.name}`);
        if (!auth.ok) {
          if (auth.error) setError(auth.error);
          return;
        }
        const res = await macPilotApi.unlockSensitiveFile(entry.path);
        const streamUrl = await macPilotApi.getStreamUrl("");
        const origin = streamUrl.split("/api/v1")[0];
        await shareOrDownload(entry, `${origin}${res.downloadUrl}`);
        return;
      }
      const url = await macPilotApi.getStreamUrl(entry.path);
      if (
        entry.mimeType.startsWith("video/") ||
        entry.mimeType.startsWith("audio/") ||
        entry.mimeType.startsWith("image/")
      ) {
        setPlayingEntry({ entry, url });
        return;
      }
      if (
        entry.mimeType.startsWith("text/") ||
        /\.(md|txt|json|ts|tsx|js|jsx|py|sh|yml|yaml|toml|css|html)$/i.test(entry.name)
      ) {
        const res = await fetch(url);
        const text = await res.text();
        setPlayingEntry({ entry, url, textContent: text.slice(0, 50_000) });
        return;
      }
      await shareOrDownload(entry, url);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not open file");
    }
  };

  if (!daemonUrl) {
    return (
      <View style={styles.padded}>
        <HudEmpty
          icon="desktop-outline"
          title="Daemon not connected"
          hint="Configure your Remote Mac URL in Settings to search and stream files from your Mac."
          action={<Button label="Open Settings" variant="accent" onPress={onOpenDaemon} />}
        />
      </View>
    );
  }

  const sortedEntries = useMemo(() => {
    const copy = [...entries];
    copy.sort((a, b) => {
      if (a.isDir !== b.isDir) return a.isDir ? -1 : 1;
      let cmp = 0;
      if (sort.key === "size") {
        cmp = a.size - b.size;
      } else {
        cmp = a.name.localeCompare(b.name);
      }
      return sort.dir === "asc" ? cmp : -cmp;
    });
    return copy;
  }, [entries, sort]);

  const fileColumns = useMemo<DataColumn<FileEntry>[]>(
    () => [
      {
        key: "name",
        label: "Name",
        sortable: true,
        render: (item) => (
          <View style={styles.tableNameCell}>
            <Ionicons
              name={iconForEntry(item)}
              size={14}
              color={item.isDir ? macAccent : palette.fgMuted}
            />
            <CellText>{item.name}</CellText>
          </View>
        ),
      },
      {
        key: "size",
        label: "Size",
        width: 80,
        align: "right",
        sortable: true,
        render: (item) => (
          <CellText muted mono>
            {item.isDir ? "DIR" : formatFileSize(item.size)}
          </CellText>
        ),
      },
    ],
    [macAccent, palette.fgMuted, styles.tableNameCell],
  );

  return (
    <View style={styles.root}>
      <View style={styles.searchBar}>
        <View style={styles.flex}>
          <Input
            value={query}
            onChangeText={setQuery}
            placeholder="Search files & media (mdfind + fd)…"
            onSubmitEditing={() => void runSearch()}
            returnKeyType="search"
            clearable
            onClear={() => {
              setQuery("");
              setActiveQuickRoot("roots");
              updateHistoryStack([]);
              void loadBrowse();
            }}
          />
        </View>
        <Button label="Search" size="sm" onPress={() => void runSearch()} />
      </View>

      <View style={styles.quickRootsWrap}>
        <ChipRow
          value={activeQuickRoot}
          accent={macAccent}
          options={QUICK_ROOTS.map((r) => ({ value: r.id, label: r.label }))}
          onChange={(nextId) => {
            const root = QUICK_ROOTS.find((r) => r.id === nextId);
            if (!root) return;
            setActiveQuickRoot(root.id);
            if (root.id === "roots") {
              updateHistoryStack([]);
              void loadBrowse();
            } else {
              void navigateToDir(root.dir, true);
            }
          }}
        />
      </View>

      <View
        style={[
          styles.crumbRow,
          { backgroundColor: palette.surfaceAlt, borderBottomColor: palette.border },
        ]}
      >
        <Text style={[styles.crumb, { color: palette.fgMuted }]} numberOfLines={1}>
          {currentDir}
        </Text>
        <Pressable
          onPress={() => setViewMode((m) => (m === "list" ? "table" : "list"))}
          hitSlop={8}
          accessibilityLabel="Toggle file view"
          style={styles.viewToggleBtn}
        >
          <Ionicons
            name={viewMode === "list" ? "grid-outline" : "list-outline"}
            size={15}
            color={macAccent}
          />
        </Pressable>
        {currentDir !== "roots" ? (
          <View style={{ flexDirection: "row", alignItems: "center", gap: 6 }}>
            <Button
              label="Up"
              variant="outline"
              size="sm"
              onPress={() => {
                void goBackFolder();
              }}
            />
            <Button
              label="Roots"
              variant="outline"
              size="sm"
              onPress={() => {
                setActiveQuickRoot("roots");
                updateHistoryStack([]);
                void loadBrowse();
              }}
            />
          </View>
        ) : (
          <Badge label="Mac Roots" />
        )}
      </View>

      <View style={styles.errorWrap}>
        <ErrorBanner
          message={error}
          onRetry={() => void loadBrowse(currentDir === "roots" ? undefined : currentDir)}
          onDismiss={() => setError(null)}
        />
      </View>

      {loading && entries.length === 0 ? (
        <View style={styles.padded}>
          <LoadingState label="Loading Mac files..." />
        </View>
      ) : (
        <ScrollView
          contentContainerStyle={styles.listWrap}
          refreshControl={
            <RefreshControl
              refreshing={refreshing}
              onRefresh={() =>
                void loadBrowse(
                  currentDir === "roots" || currentDir.startsWith("search:")
                    ? undefined
                    : currentDir,
                  true,
                )
              }
              tintColor={palette.fg}
            />
          }
          showsVerticalScrollIndicator={false}
        >
          {entries.length === 0 ? (
            <HudEmpty
              icon="folder-open-outline"
              title="No files found"
              hint="Try another folder or search query."
            />
          ) : viewMode === "table" ? (
            <DataTable
              title="Mac Files"
              rows={sortedEntries}
              columns={fileColumns}
              rowKey={(item) => item.path}
              density={density}
              onDensityChange={setDensity}
              sort={sort}
              onSortChange={setSort}
              onRowPress={(item) => void handleOpenEntry(item)}
            />
          ) : (
            <ListGroup>
              {entries.map((item, idx) => {
                const isMedia =
                  !item.isDir &&
                  (item.mimeType.startsWith("video/") || item.mimeType.startsWith("audio/"));
                return (
                  <ListRow
                    key={item.path}
                    label={item.name}
                    subtitle={
                      item.isDir ? "Folder" : `${formatFileSize(item.size)} · ${item.mimeType}`
                    }
                    chevron={item.isDir}
                    isLast={idx === entries.length - 1}
                    left={
                      <View style={[styles.fileIconBadge, { backgroundColor: palette.surfaceAlt }]}>
                        <Ionicons name={iconForEntry(item)} size={17} color={palette.fg} />
                      </View>
                    }
                    right={
                      !item.isDir && !item.isSensitive ? (
                        downloadingPath === item.path ? (
                          <ActivityIndicator size="small" color={palette.fg} />
                        ) : (
                          <Button
                            label={isMedia ? "Play" : "Share"}
                            variant={isMedia ? "default" : "outline"}
                            size="sm"
                            onPress={() =>
                              void (isMedia ? handleOpenEntry(item) : shareOrDownload(item))
                            }
                          />
                        )
                      ) : item.isSensitive ? (
                        <Badge label="Biometric" />
                      ) : undefined
                    }
                    onPress={() => void handleOpenEntry(item)}
                  />
                );
              })}
            </ListGroup>
          )}
        </ScrollView>
      )}

      <BottomSheet
        visible={Boolean(playingEntry)}
        title={playingEntry?.entry.name ?? "Preview"}
        subtitle={
          playingEntry
            ? `${formatFileSize(playingEntry.entry.size)} · ${playingEntry.entry.mimeType}`
            : undefined
        }
        onClose={() => setPlayingEntry(null)}
        tall
        footer={
          playingEntry ? (
            <Button
              label="Download & Share"
              variant="accent"
              onPress={() => void shareOrDownload(playingEntry.entry, playingEntry.url)}
            />
          ) : undefined
        }
      >
        {playingEntry ? (
          playingEntry.textContent !== undefined ? (
            <View style={styles.textPreviewBox}>
              <Text style={styles.textPreviewCode} selectable>
                {playingEntry.textContent}
              </Text>
            </View>
          ) : playingEntry.entry.mimeType.startsWith("image/") ? (
            <Image
              source={{ uri: playingEntry.url }}
              style={styles.mediaPreview}
              resizeMode="contain"
            />
          ) : (
            <Video
              source={{ uri: playingEntry.url }}
              style={styles.mediaPreview}
              useNativeControls
              resizeMode={ResizeMode.CONTAIN}
              shouldPlay
            />
          )
        ) : null}
      </BottomSheet>
    </View>
  );
}

const createStyles = (palette: ThemePalette) =>
  StyleSheet.create({
    root: { flex: 1 },
    flex: { flex: 1 },
    padded: { padding: 18 },
    searchBar: {
      flexDirection: "row",
      alignItems: "center",
      gap: 8,
      paddingHorizontal: 18,
      paddingTop: 12,
    },
    quickRootsWrap: {
      paddingHorizontal: 18,
      paddingTop: 8,
    },
    viewToggleBtn: {
      width: 30,
      height: 30,
      borderRadius: 9,
      borderWidth: 1,
      borderColor: palette.border,
      backgroundColor: palette.surface,
      alignItems: "center",
      justifyContent: "center",
    },
    tableNameCell: {
      flexDirection: "row",
      alignItems: "center",
      gap: 8,
      minWidth: 0,
    },
    textPreviewBox: {
      borderRadius: 14,
      borderWidth: 1,
      borderColor: palette.border,
      backgroundColor: palette.surface,
      padding: 14,
    },
    textPreviewCode: {
      color: palette.fg,
      fontFamily: MONO_FONT,
      fontSize: 12.5,
      lineHeight: 19,
    },
    mediaPreview: {
      width: "100%",
      height: 360,
      borderRadius: 14,
      backgroundColor: "#000000",
    },
    quickRootsRow: {
      paddingHorizontal: 18,
      gap: 8,
      alignItems: "center",
    },
    rootChip: {
      paddingHorizontal: 12,
      paddingVertical: 6,
      borderRadius: 999,
      borderWidth: 1,
      borderColor: palette.border,
      backgroundColor: palette.surface,
    },
    rootChipActive: {
      backgroundColor: palette.invertedBg,
      borderColor: palette.invertedBg,
    },
    rootChipText: {
      fontSize: 12,
      fontWeight: "600",
      color: palette.fgMuted,
    },
    rootChipTextActive: {
      color: palette.invertedFg,
    },
    crumbRow: {
      flexDirection: "row",
      alignItems: "center",
      justifyContent: "space-between",
      paddingHorizontal: 18,
      paddingTop: 8,
      paddingBottom: 6,
      gap: 10,
    },
    crumb: {
      flex: 1,
      fontFamily: MONO_FONT,
      fontSize: 11.5,
      color: palette.fgMuted,
      ...TABULAR_NUMS,
    },
    errorWrap: {
      paddingHorizontal: 18,
      paddingBottom: 4,
    },
    listWrap: {
      paddingHorizontal: 18,
      paddingTop: 6,
      paddingBottom: 28,
    },
    fileIconBadge: {
      width: 34,
      height: 34,
      borderRadius: 10,
      backgroundColor: palette.surfaceAlt,
      alignItems: "center",
      justifyContent: "center",
    },
    playerSafe: { flex: 1, backgroundColor: palette.invertedBg },
    playerHeader: {
      flexDirection: "row",
      alignItems: "center",
      justifyContent: "space-between",
      paddingHorizontal: 16,
      paddingVertical: 12,
      borderBottomWidth: 1,
      borderBottomColor: "#27272A",
      gap: 10,
    },
    playerTitle: { fontSize: 15, fontWeight: "700", color: palette.invertedFg, flex: 1 },
    playerActions: { flexDirection: "row", gap: 8, alignItems: "center" },
    playerBtnOutline: {
      paddingHorizontal: 12,
      paddingVertical: 7,
      borderRadius: 9,
      borderWidth: 1,
      borderColor: palette.invertedBorder,
    },
    playerBtnOutlineText: { fontSize: 12.5, fontWeight: "600", color: palette.invertedFg },
    playerBtnSolid: {
      paddingHorizontal: 12,
      paddingVertical: 7,
      borderRadius: 9,
      backgroundColor: palette.invertedFg,
    },
    playerBtnSolidText: { fontSize: 12.5, fontWeight: "700", color: palette.invertedBg },
    video: { flex: 1, width: "100%", backgroundColor: "#000000" },
  });
