import { Ionicons } from "@expo/vector-icons";
import { ResizeMode, Video } from "expo-av";
import * as FileSystem from "expo-file-system";
import * as Linking from "expo-linking";
import * as Sharing from "expo-sharing";
import { useCallback, useEffect, useRef, useState } from "react";
import {
  ActivityIndicator,
  BackHandler,
  Modal,
  Pressable,
  RefreshControl,
  ScrollView,
  StyleSheet,
  Text,
  View,
} from "react-native";
import { ListGroup, ListRow, ModalSafeArea } from "../../components/primitives";
import { Badge, Button, EmptyState, ErrorBanner, Input, LoadingState } from "../../components/ui";
import { authenticateBiometric } from "../../lib/biometrics";
import { macPilotApi } from "../../lib/mac-pilot/api";
import { popFolderHistory, pushFolderHistory } from "../../lib/mac-pilot/files-history";
import type { FileEntry } from "../../lib/mac-pilot/types";
import { useMacPilotStore } from "../../state/mac-pilot-store";
import { MONO_FONT, TABULAR_NUMS, useThemePalette, useThemedStyles } from "../../theme/bw";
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
  const [playingEntry, setPlayingEntry] = useState<{ entry: FileEntry; url: string } | null>(null);
  const [downloadingPath, setDownloadingPath] = useState<string | null>(null);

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

  const canGoBack = historyStack.length > 0 || currentDir !== "roots";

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
      if (entry.mimeType.startsWith("video/") || entry.mimeType.startsWith("audio/")) {
        setPlayingEntry({ entry, url });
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
        <EmptyState
          title="Daemon not connected"
          subtitle="Configure your Remote Mac URL in Settings to search and stream files from your Mac."
          actionLabel="Open Settings"
          onAction={onOpenDaemon}
        />
      </View>
    );
  }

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

      <ScrollView
        horizontal
        showsHorizontalScrollIndicator={false}
        contentContainerStyle={styles.quickRootsRow}
        style={styles.quickRootsWrap}
      >
        {QUICK_ROOTS.map((root) => {
          const active = activeQuickRoot === root.id;
          return (
            <Pressable
              key={root.id}
              onPress={() => {
                setQuery("");
                setActiveQuickRoot(root.id);
                if (!root.dir) {
                  updateHistoryStack([]);
                  void loadBrowse();
                } else {
                  void navigateToDir(root.dir, true);
                }
              }}
              style={[
                styles.rootChip,
                { borderColor: palette.border, backgroundColor: palette.surface },
                active && { backgroundColor: palette.invertedBg, borderColor: palette.invertedBg },
              ]}
            >
              <Text
                style={[
                  styles.rootChipText,
                  { color: active ? palette.invertedFg : palette.fgMuted },
                ]}
              >
                {root.label}
              </Text>
            </Pressable>
          );
        })}
      </ScrollView>

      <View
        style={[
          styles.crumbRow,
          { backgroundColor: palette.surfaceAlt, borderBottomColor: palette.border },
        ]}
      >
        <Text style={[styles.crumb, { color: palette.fgMuted }]} numberOfLines={1}>
          {currentDir}
        </Text>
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
            <EmptyState title="No files found" subtitle="Try another folder or search query." />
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

      <Modal
        visible={Boolean(playingEntry)}
        animationType="slide"
        onRequestClose={() => setPlayingEntry(null)}
      >
        <ModalSafeArea style={styles.playerSafe}>
          <View style={styles.playerHeader}>
            <Text style={styles.playerTitle} numberOfLines={1}>
              {playingEntry?.entry.name}
            </Text>
            <View style={styles.playerActions}>
              {playingEntry ? (
                <Pressable
                  onPress={() => void shareOrDownload(playingEntry.entry, playingEntry.url)}
                  style={styles.playerBtnOutline}
                >
                  <Text style={styles.playerBtnOutlineText}>Download</Text>
                </Pressable>
              ) : null}
              <Pressable onPress={() => setPlayingEntry(null)} style={styles.playerBtnSolid}>
                <Text style={styles.playerBtnSolidText}>Close</Text>
              </Pressable>
            </View>
          </View>
          {playingEntry ? (
            <Video
              source={{ uri: playingEntry.url }}
              style={styles.video}
              useNativeControls
              resizeMode={ResizeMode.CONTAIN}
              shouldPlay
            />
          ) : null}
        </ModalSafeArea>
      </Modal>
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
      maxHeight: 46,
      marginTop: 8,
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
