import { Ionicons } from "@expo/vector-icons";
import { useRouter } from "expo-router";
import { useCallback, useEffect, useMemo, useState } from "react";
import { Pressable, RefreshControl, ScrollView, StyleSheet, Text, View } from "react-native";
import { BOTTOM_DOCK_CLEARANCE } from "../../../src/components/bottom-tab-bar";
import { ListGroup, ListRow, Screen, SectionLabel } from "../../../src/components/primitives";
import { Badge, EmptyState, ErrorBanner, HeroBanner, Input } from "../../../src/components/ui";
import { macPilotApi } from "../../../src/lib/mac-pilot/api";
import type { AgyConversationSummary, ProjectInfo } from "../../../src/lib/mac-pilot/types";
import { useMacPilotStore } from "../../../src/state/mac-pilot-store";
import { TABULAR_NUMS, useThemePalette, useThemedStyles } from "../../../src/theme/bw";
import type { ThemePalette } from "../../../src/theme/themes";

type HubFilter = "all" | "agy" | "opencode" | "repos";

const FILTER_OPTIONS: ReadonlyArray<{ id: HubFilter; label: string }> = [
  { id: "all", label: "All" },
  { id: "agy", label: "Antigravity" },
  { id: "opencode", label: "OpenCode" },
  { id: "repos", label: "Repos" },
];

type DateBucket = "Today" | "Yesterday" | "Previous 7 Days" | "Older";

function getDateBucket(isoDate: string): DateBucket {
  const parsed = Date.parse(isoDate);
  if (Number.isNaN(parsed)) return "Older";
  const now = new Date();
  const startOfToday = new Date(now.getFullYear(), now.getMonth(), now.getDate()).getTime();
  const startOfYesterday = startOfToday - 86_400_000;
  const startOf7Days = startOfToday - 7 * 86_400_000;
  if (parsed >= startOfToday) return "Today";
  if (parsed >= startOfYesterday) return "Yesterday";
  if (parsed >= startOf7Days) return "Previous 7 Days";
  return "Older";
}

const BUCKET_ORDER: readonly DateBucket[] = ["Today", "Yesterday", "Previous 7 Days", "Older"];

export default function RemoteMacHubScreen() {
  const styles = useThemedStyles(createStyles);
  const router = useRouter();
  const palette = useThemePalette();
  const [search, setSearch] = useState("");
  const [filter, setFilter] = useState<HubFilter>("all");
  const [projects, setProjects] = useState<ProjectInfo[]>([]);
  const [chats, setChats] = useState<AgyConversationSummary[]>([]);
  const [refreshing, setRefreshing] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const daemonUrl = useMacPilotStore((s) => s.daemonUrl);
  const wsConnected = useMacPilotStore((s) => s.wsConnected);
  const pendingApprovals = useMacPilotStore((s) => s.pendingApprovals.length);
  const activeProjectId = useMacPilotStore((s) => s.activeProjectId);
  const activeAgyConversationId = useMacPilotStore((s) => s.activeAgyConversationId);
  const activeGlobalThreadId = useMacPilotStore((s) => s.activeGlobalThreadId);
  const globalThreads = useMacPilotStore((s) => s.globalThreads);
  const setActiveProjectId = useMacPilotStore((s) => s.setActiveProjectId);
  const setActiveAgyConversation = useMacPilotStore((s) => s.setActiveAgyConversation);
  const startNewGlobalThread = useMacPilotStore((s) => s.startNewGlobalThread);
  const selectGlobalThread = useMacPilotStore((s) => s.selectGlobalThread);

  const load = useCallback(
    async (isRefresh = false) => {
      if (!daemonUrl) {
        setProjects([]);
        setChats([]);
        setError(null);
        setRefreshing(false);
        return;
      }
      if (isRefresh) setRefreshing(true);
      setError(null);
      try {
        const [projRes, agyRes] = await Promise.all([
          macPilotApi.getProjects(),
          macPilotApi.listAgyConversations().catch(() => ({ conversations: [] })),
        ]);
        setProjects(projRes.projects);
        setChats(agyRes.conversations);
      } catch (err) {
        setError(err instanceof Error ? err.message : "Could not reach Remote Mac daemon");
      } finally {
        setRefreshing(false);
      }
    },
    [daemonUrl],
  );

  useEffect(() => {
    void load(false);
  }, [load]);

  const openChat = () => {
    router.push("/modules/mac-pilot/chat");
  };

  const startNewChat = () => {
    startNewGlobalThread();
    openChat();
  };

  const filteredProjects = useMemo(() => {
    if (filter === "agy" || filter === "opencode") return [];
    const q = search.trim().toLowerCase();
    return projects.filter(
      (p) => !q || p.name.toLowerCase().includes(q) || p.branch.toLowerCase().includes(q),
    );
  }, [projects, filter, search]);

  const groupedSessions = useMemo(() => {
    if (filter === "repos") return [];
    const q = search.trim().toLowerCase();

    type UnifiedSessionItem = {
      id: string;
      title: string;
      provider: "Global" | "Antigravity" | "OpenCode";
      subtitle: string;
      updatedAt: string;
      kind: "global" | "agent";
    };

    const items: UnifiedSessionItem[] = [];

    if (filter === "all") {
      for (const gt of globalThreads) {
        if (gt.messages.length === 0) continue;
        const title = gt.title?.trim() || "Global Chat";
        if (q && !title.toLowerCase().includes(q)) continue;
        items.push({
          id: gt.id,
          title,
          provider: "Global",
          subtitle: `Global · ${gt.messages.length} messages`,
          updatedAt: gt.updatedAt,
          kind: "global",
        });
      }
    }

    for (const c of chats) {
      const isOc = c.id.startsWith("oc:");
      if (filter === "agy" && isOc) continue;
      if (filter === "opencode" && !isOc) continue;
      const title = c.title?.trim() || (isOc ? "OpenCode Session" : "Antigravity Session");
      if (q && !title.toLowerCase().includes(q)) continue;
      items.push({
        id: c.id,
        title,
        provider: isOc ? "OpenCode" : "Antigravity",
        subtitle: `${isOc ? "OpenCode" : "Antigravity"} · ${c.messageCount} messages`,
        updatedAt: c.updatedAt,
        kind: "agent",
      });
    }

    items.sort((a, b) => Date.parse(b.updatedAt) - Date.parse(a.updatedAt));

    const map = new Map<DateBucket, UnifiedSessionItem[]>();
    for (const b of BUCKET_ORDER) map.set(b, []);
    for (const item of items) {
      map.get(getDateBucket(item.updatedAt))?.push(item);
    }
    return BUCKET_ORDER.map((bucket) => ({
      bucket,
      items: map.get(bucket) ?? [],
    })).filter((g) => g.items.length > 0);
  }, [chats, globalThreads, filter, search]);

  const statusText = !daemonUrl ? "Setup required" : wsConnected ? "Online" : "Offline";

  return (
    <Screen
      scroll={false}
      contentStyle={styles.screenContent}
      header={
        <View style={[styles.topBar, { borderBottomColor: palette.border }]}>
          <Pressable onPress={() => router.push("/settings")} hitSlop={8} style={styles.statusRow}>
            <View
              style={[
                styles.statusDot,
                wsConnected
                  ? styles.dotOnline
                  : daemonUrl
                    ? { backgroundColor: palette.danger }
                    : { backgroundColor: palette.fgSubtle },
              ]}
            />
            <Text style={[styles.statusLabel, { color: palette.fgMuted }]}>{statusText}</Text>
          </Pressable>

          <View style={styles.rightActions}>
            {pendingApprovals > 0 ? (
              <Pressable
                onPress={openChat}
                hitSlop={8}
                style={[styles.approvalPill, { backgroundColor: palette.danger }]}
              >
                <Ionicons name="shield-outline" size={13} color={palette.invertedFg} />
                <Text style={[styles.approvalText, { color: palette.invertedFg }, TABULAR_NUMS]}>
                  {pendingApprovals}
                </Text>
              </Pressable>
            ) : null}

            <Pressable
              onPress={() => router.push("/modules/mac-pilot/files")}
              hitSlop={8}
              accessibilityLabel="Mac Files & Media"
              style={({ pressed }) => [
                styles.iconChipBtn,
                { borderColor: palette.border, backgroundColor: palette.surface },
                pressed && styles.pressed,
              ]}
            >
              <Ionicons name="folder-outline" size={17} color={palette.fg} />
            </Pressable>

            <Pressable
              onPress={startNewChat}
              hitSlop={8}
              accessibilityLabel="New Chat"
              style={({ pressed }) => [
                styles.newBtn,
                { backgroundColor: palette.invertedBg },
                pressed && styles.pressed,
              ]}
            >
              <Ionicons name="add" size={16} color={palette.invertedFg} />
              <Text style={[styles.newBtnText, { color: palette.invertedFg }]}>New</Text>
            </Pressable>
          </View>
        </View>
      }
    >
      <ScrollView
        contentContainerStyle={styles.scrollBody}
        refreshControl={
          <RefreshControl
            refreshing={refreshing}
            onRefresh={() => void load(true)}
            tintColor={palette.fg}
          />
        }
        showsVerticalScrollIndicator={false}
        keyboardShouldPersistTaps="handled"
      >
        {!daemonUrl ? (
          <HeroBanner
            kicker="Remote Mac · Setup"
            title="Connect Your Mac"
            subtitle="Pair your Mac daemon over Tailscale or LAN to run agents & browse files."
            right={
              <Pressable
                onPress={() => router.push("/settings")}
                style={[styles.heroBtn, { backgroundColor: palette.invertedFg }]}
              >
                <Text style={[styles.heroBtnText, { color: palette.invertedBg }]}>Setup</Text>
              </Pressable>
            }
          />
        ) : null}

        <ErrorBanner
          message={error}
          onRetry={() => void load(false)}
          onDismiss={() => setError(null)}
        />

        <Input
          value={search}
          onChangeText={setSearch}
          placeholder="Search sessions & repos…"
          clearable
          onClear={() => setSearch("")}
        />

        <ScrollView
          horizontal
          showsHorizontalScrollIndicator={false}
          contentContainerStyle={styles.filterRow}
        >
          {FILTER_OPTIONS.map((opt) => {
            const active = filter === opt.id;
            return (
              <Pressable
                key={opt.id}
                onPress={() => setFilter(opt.id)}
                style={({ pressed }) => [
                  styles.filterPill,
                  { borderColor: palette.border, backgroundColor: palette.surface },
                  active && {
                    backgroundColor: palette.invertedBg,
                    borderColor: palette.invertedBg,
                  },
                  pressed && { opacity: 0.72 },
                ]}
              >
                <Text
                  style={[
                    styles.filterText,
                    { color: active ? palette.invertedFg : palette.fgMuted },
                  ]}
                >
                  {opt.label}
                </Text>
              </Pressable>
            );
          })}
        </ScrollView>

        {filter === "all" || filter === "repos" ? (
          <>
            <SectionLabel label="Workspaces" />
            <ListGroup>
              <ListRow
                label="New Global Chat"
                subtitle="Start a fresh general or Ollama conversation"
                left={
                  <View style={[styles.rowIcon, { backgroundColor: palette.surfaceAlt }]}>
                    <Ionicons name="add-circle-outline" size={18} color={palette.fg} />
                  </View>
                }
                chevron
                isLast={filteredProjects.length === 0}
                onPress={startNewChat}
              />
              {filteredProjects.map((p, idx) => {
                const isSelected = activeProjectId === p.id && !activeAgyConversationId;
                return (
                  <ListRow
                    key={p.id}
                    label={p.name}
                    subtitle={p.lastCommit}
                    left={
                      <View
                        style={[
                          styles.rowIcon,
                          { backgroundColor: palette.surfaceAlt },
                          isSelected && { backgroundColor: palette.invertedBg },
                        ]}
                      >
                        <Ionicons
                          name="git-branch-outline"
                          size={17}
                          color={isSelected ? palette.invertedFg : palette.fg}
                        />
                      </View>
                    }
                    right={
                      <Badge
                        label={`${p.branch}${p.dirty ? " · dirty" : ""}`}
                        inverted={isSelected}
                      />
                    }
                    chevron
                    isLast={idx === filteredProjects.length - 1}
                    onPress={() => {
                      setActiveProjectId(p.id);
                      openChat();
                    }}
                  />
                );
              })}
            </ListGroup>
          </>
        ) : null}

        {groupedSessions.map((group) => (
          <View key={group.bucket} style={styles.groupBlock}>
            <SectionLabel label={group.bucket} />
            <ListGroup>
              {group.items.map((session, idx) => {
                const isSelected =
                  session.kind === "global"
                    ? activeGlobalThreadId === session.id
                    : activeAgyConversationId === session.id;
                return (
                  <ListRow
                    key={session.id}
                    label={session.title}
                    subtitle={session.subtitle}
                    left={
                      <View
                        style={[
                          styles.rowIcon,
                          { backgroundColor: palette.surfaceAlt },
                          isSelected && { backgroundColor: palette.invertedBg },
                        ]}
                      >
                        <Ionicons
                          name={session.kind === "global" ? "globe-outline" : "chatbubble-outline"}
                          size={16}
                          color={isSelected ? palette.invertedFg : palette.fg}
                        />
                      </View>
                    }
                    right={isSelected ? <Badge label="Active" inverted /> : undefined}
                    chevron
                    isLast={idx === group.items.length - 1}
                    onPress={() => {
                      if (session.kind === "global") {
                        selectGlobalThread(session.id);
                      } else {
                        setActiveAgyConversation(session.id, session.title);
                      }
                      openChat();
                    }}
                  />
                );
              })}
            </ListGroup>
          </View>
        ))}

        {daemonUrl && filter !== "repos" && groupedSessions.length === 0 ? (
          <EmptyState
            title="No matching sessions"
            subtitle="Tap + New in the top right to start a fresh Remote Mac session."
          />
        ) : null}
      </ScrollView>
    </Screen>
  );
}

const createStyles = (palette: ThemePalette) =>
  StyleSheet.create({
    screenContent: {
      flex: 1,
      paddingHorizontal: 0,
      paddingTop: 0,
      paddingBottom: 0,
    },
    topBar: {
      flexDirection: "row",
      alignItems: "center",
      justifyContent: "space-between",
      paddingHorizontal: 18,
      paddingTop: 6,
      paddingBottom: 12,
      borderBottomWidth: StyleSheet.hairlineWidth,
      borderBottomColor: palette.border,
    },
    titleBlock: { gap: 2 },
    topTitle: {
      fontSize: 22,
      fontWeight: "800",
      letterSpacing: -0.5,
      color: palette.fg,
    },
    statusRow: {
      flexDirection: "row",
      alignItems: "center",
      gap: 6,
    },
    statusDot: { width: 7, height: 7, borderRadius: 4 },
    dotOnline: { backgroundColor: "#16A34A" },
    dotOffline: { backgroundColor: palette.danger },
    dotSetup: { backgroundColor: palette.fgSubtle },
    statusLabel: { fontSize: 12, fontWeight: "600", color: palette.fgMuted },
    rightActions: {
      flexDirection: "row",
      alignItems: "center",
      gap: 7,
    },
    approvalPill: {
      flexDirection: "row",
      alignItems: "center",
      gap: 4,
      paddingHorizontal: 8,
      paddingVertical: 6,
      borderRadius: 999,
      backgroundColor: palette.danger,
    },
    approvalText: { fontSize: 11.5, fontWeight: "800", color: palette.invertedFg },
    iconChipBtn: {
      width: 34,
      height: 34,
      borderRadius: 10,
      borderWidth: 1,
      borderColor: palette.border,
      backgroundColor: palette.surface,
      alignItems: "center",
      justifyContent: "center",
    },
    newBtn: {
      flexDirection: "row",
      alignItems: "center",
      gap: 4,
      paddingHorizontal: 11,
      height: 34,
      borderRadius: 10,
      backgroundColor: palette.invertedBg,
    },
    newBtnText: { fontSize: 12.5, fontWeight: "700", color: palette.invertedFg },
    pressed: { opacity: 0.72 },
    scrollBody: {
      padding: 18,
      paddingBottom: BOTTOM_DOCK_CLEARANCE + 16,
      gap: 14,
    },
    heroBtn: {
      paddingHorizontal: 12,
      paddingVertical: 7,
      borderRadius: 999,
      backgroundColor: palette.invertedFg,
    },
    heroBtnText: { fontSize: 12, fontWeight: "700", color: palette.invertedBg },
    filterRow: { gap: 8 },
    filterPill: {
      paddingHorizontal: 12,
      paddingVertical: 6,
      borderRadius: 999,
      borderWidth: 1,
      borderColor: palette.border,
      backgroundColor: palette.surface,
    },
    filterPillActive: {
      backgroundColor: palette.invertedBg,
      borderColor: palette.invertedBg,
    },
    filterText: { fontSize: 12, fontWeight: "600", color: palette.fgMuted },
    filterTextActive: { color: palette.invertedFg },
    groupBlock: { gap: 8 },
    rowIcon: {
      width: 32,
      height: 32,
      borderRadius: 9,
      backgroundColor: palette.surfaceAlt,
      alignItems: "center",
      justifyContent: "center",
    },
    rowIconActive: {
      backgroundColor: palette.invertedBg,
    },
  });
