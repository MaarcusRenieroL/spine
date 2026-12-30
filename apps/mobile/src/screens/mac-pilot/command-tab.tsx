import { Ionicons } from "@expo/vector-icons";
import { Audio } from "expo-av";
import * as Clipboard from "expo-clipboard";
import * as Linking from "expo-linking";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  ActivityIndicator,
  FlatList,
  Pressable,
  StyleSheet,
  Text,
  TextInput,
  View,
} from "react-native";
import { HudCard } from "../../components/hud";
import { ListGroup, ListRow } from "../../components/primitives";
import { Button, LoadingState } from "../../components/ui";
import { authenticateBiometric } from "../../lib/biometrics";
import { macPilotApi } from "../../lib/mac-pilot/api";
import type { AgentId } from "../../lib/mac-pilot/types";
import { type MacPilotFeedItem, useMacPilotStore } from "../../state/mac-pilot-store";
import { MONO_FONT, useThemePalette } from "../../theme/bw";
import { getModuleAccent } from "../../theme/module-accents";
import type { ThemePalette } from "../../theme/themes";
import { ChatMessageView, DiffViewer } from "./chat-message-view";

const SUGGESTION_CHIPS: ReadonlyArray<{
  title: string;
  subtitle: string;
  prompt: string;
  icon: keyof typeof Ionicons.glyphMap;
  fillOnly?: boolean;
}> = [
  {
    title: "Check git status",
    subtitle: "Branches & dirty repos",
    prompt: "Check git status across my active projects",
    icon: "git-branch-outline",
  },
  {
    title: "Find a file",
    subtitle: "Spotlight + fd search",
    prompt: "/find ",
    icon: "search-outline",
    fillOnly: true,
  },
  {
    title: "Private summary",
    subtitle: "Offline via Ollama",
    prompt: "private summarize what I should focus on today",
    icon: "sparkles-outline",
  },
  {
    title: "Running tasks",
    subtitle: "Active Mac jobs",
    prompt: "/status",
    icon: "pulse-outline",
  },
];

export function CommandTab({
  onOpenDaemon,
  onOpenFiles,
  onOpenAgentPicker,
}: {
  onOpenDaemon: () => void;
  onOpenFiles: () => void;
  onOpenAgentPicker: () => void;
}) {
  const palette = useThemePalette();
  const macAccent = getModuleAccent("mac-pilot", palette.isDark);
  const styles = useMemo(() => createStyles(palette), [palette]);
  const [input, setInput] = useState("");
  const [busy, setBusy] = useState(false);
  const [loadingHistory, setLoadingHistory] = useState(false);
  const [recording, setRecording] = useState(false);
  const [transcribing, setTranscribing] = useState(false);
  const [copiedId, setCopiedId] = useState<string | null>(null);
  const [expandedLogs, setExpandedLogs] = useState<Record<string, boolean>>({});
  const [expandedDiffs, setExpandedDiffs] = useState<Record<string, boolean>>({});
  const recordingRef = useRef<Audio.Recording | null>(null);
  const listRef = useRef<FlatList<MacPilotFeedItem>>(null);
  const copyTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  useEffect(() => {
    return () => {
      if (copyTimerRef.current) clearTimeout(copyTimerRef.current);
    };
  }, []);

  const daemonUrl = useMacPilotStore((s) => s.daemonUrl);
  const activeProjectId = useMacPilotStore((s) => s.activeProjectId);
  const activeAgyConversationId = useMacPilotStore((s) => s.activeAgyConversationId);
  const activeGlobalThreadId = useMacPilotStore((s) => s.activeGlobalThreadId);
  const preferredAgent = useMacPilotStore((s) => s.preferredAgent);
  const wsConnected = useMacPilotStore((s) => s.wsConnected);
  const feed = useMacPilotStore((s) => s.feed);
  const setFeed = useMacPilotStore((s) => s.setFeed);
  const pushFeed = useMacPilotStore((s) => s.pushFeed);
  const upsertTaskInFeed = useMacPilotStore((s) => s.upsertTaskInFeed);
  const resolveApproval = useMacPilotStore((s) => s.resolveApproval);

  const loadSessionHistory = useCallback(async () => {
    if (!daemonUrl || activeGlobalThreadId) return;
    setLoadingHistory(true);
    try {
      if (activeAgyConversationId) {
        const res = await macPilotApi.getAgyConversation(activeAgyConversationId);
        const items: MacPilotFeedItem[] = res.messages.map((m) => ({
          id: m.id,
          kind: m.role === "user" ? "user" : m.role === "assistant" ? "assistant" : "info",
          text: m.content,
          agentId: m.agentId,
          createdAt: m.createdAt,
        }));
        setFeed(items);
      } else {
        const key = activeProjectId ?? "global";
        const res = await macPilotApi.getSessionHistory(key);
        const items: MacPilotFeedItem[] = res.messages.map((m) => ({
          id: m.id,
          kind: m.role === "user" ? "user" : m.role === "assistant" ? "assistant" : "info",
          text: m.content,
          agentId: m.agentId,
          createdAt: m.createdAt,
        }));
        setFeed(items);
      }
    } catch {
      // Keep current feed if daemon unreachable
    } finally {
      setLoadingHistory(false);
    }
  }, [daemonUrl, activeAgyConversationId, activeProjectId, activeGlobalThreadId, setFeed]);

  useEffect(() => {
    void loadSessionHistory();
  }, [loadSessionHistory]);

  const submitCommand = async (rawText?: string) => {
    const text = (rawText ?? input).trim();
    if (!text || busy) return;
    if (!rawText) setInput("");

    pushFeed({ id: `u-${Date.now()}`, kind: "user", text });
    setBusy(true);
    try {
      const res = await macPilotApi.sendCommand(
        text,
        activeProjectId,
        preferredAgent,
        activeAgyConversationId ?? activeGlobalThreadId,
      );
      if (res.kind === "info") {
        pushFeed({ id: `i-${Date.now()}`, kind: "info", text: res.message });
      } else if (res.kind === "files") {
        pushFeed({
          id: `f-${Date.now()}`,
          kind: "files",
          text: `Results for "${res.query}"`,
          files: res.files,
        });
      } else {
        upsertTaskInFeed(res.task);
      }
    } catch (err) {
      pushFeed({
        id: `e-${Date.now()}`,
        kind: "info",
        text: err instanceof Error ? err.message : "Request failed — check Settings connection",
      });
    } finally {
      setBusy(false);
    }
  };

  const startVoiceRecord = async () => {
    if (recording || transcribing || busy) return;
    try {
      const perm = await Audio.requestPermissionsAsync();
      if (!perm.granted) {
        pushFeed({ id: `vp-${Date.now()}`, kind: "info", text: "Microphone permission denied." });
        return;
      }
      await Audio.setAudioModeAsync({
        allowsRecordingIOS: true,
        playsInSilentModeIOS: true,
      });
      const { recording: rec } = await Audio.Recording.createAsync(
        Audio.RecordingOptionsPresets.HIGH_QUALITY,
      );
      recordingRef.current = rec;
      setRecording(true);
    } catch (err) {
      pushFeed({
        id: `vr-${Date.now()}`,
        kind: "info",
        text: err instanceof Error ? err.message : "Failed to start recording",
      });
    }
  };

  const stopVoiceRecord = async () => {
    const rec = recordingRef.current;
    if (!rec) return;
    recordingRef.current = null;
    setRecording(false);
    setTranscribing(true);
    try {
      await rec.stopAndUnloadAsync();
      const uri = rec.getURI();
      if (!uri) return;
      const res = await macPilotApi.transcribeVoice(uri);
      if (res.text.trim()) {
        await submitCommand(res.text.trim());
      } else {
        pushFeed({ id: `vt-${Date.now()}`, kind: "info", text: "No speech detected." });
      }
    } catch (err) {
      pushFeed({
        id: `ve-${Date.now()}`,
        kind: "info",
        text: err instanceof Error ? err.message : "Voice transcription failed",
      });
    } finally {
      setTranscribing(false);
    }
  };

  const handleHandoff = async (taskId: string, targetAgent: AgentId) => {
    try {
      const res = await macPilotApi.handoffTask(taskId, targetAgent);
      upsertTaskInFeed(res.task);
    } catch (err) {
      pushFeed({
        id: `ho-${Date.now()}`,
        kind: "info",
        text: err instanceof Error ? err.message : "Handoff failed",
      });
    }
  };

  const handleApproval = async (approvalId: string, approved: boolean) => {
    const auth = await authenticateBiometric(
      approved ? "Confirm critical Mac action" : "Deny critical Mac action",
    );
    if (!auth.ok) return;
    try {
      await macPilotApi.decideApproval(approvalId, approved);
      resolveApproval(approvalId);
      pushFeed({
        id: `a-${Date.now()}`,
        kind: "info",
        text: `Action ${approved ? "approved" : "denied"}.`,
      });
    } catch (err) {
      pushFeed({
        id: `ae-${Date.now()}`,
        kind: "info",
        text: err instanceof Error ? err.message : "Approval failed",
      });
    }
  };

  const copyMessage = async (id: string, text: string) => {
    await Clipboard.setStringAsync(text);
    setCopiedId(id);
    if (copyTimerRef.current) clearTimeout(copyTimerRef.current);
    copyTimerRef.current = setTimeout(() => {
      setCopiedId((curr) => (curr === id ? null : curr));
    }, 1800);
  };

  const renderItem = ({ item }: { item: MacPilotFeedItem }) => {
    if (item.kind === "user") {
      return (
        <View style={styles.userBubbleWrap}>
          <View style={styles.userBubble}>
            <Text style={styles.userText} selectable>
              {item.text}
            </Text>
          </View>
        </View>
      );
    }

    if (item.kind === "assistant") {
      const isCopied = copiedId === item.id;
      return (
        <View style={styles.assistantBlock}>
          <View style={styles.assistantMeta}>
            <View style={styles.assistantAvatar}>
              <Ionicons name="terminal-outline" size={12} color={palette.invertedFg} />
            </View>
            <Text style={styles.agentLabel}>{item.agentId || "assistant"}</Text>
          </View>
          <ChatMessageView text={item.text || ""} />
          <Pressable
            onPress={() => void copyMessage(item.id, item.text || "")}
            hitSlop={11}
            style={styles.copyBtn}
          >
            <Ionicons
              name={isCopied ? "checkmark" : "copy-outline"}
              size={13}
              color={palette.fgSubtle}
            />
            <Text style={styles.copyBtnText}>{isCopied ? "Copied" : "Copy"}</Text>
          </Pressable>
        </View>
      );
    }

    if (item.kind === "info") {
      return (
        <View style={styles.infoPill}>
          <Text style={styles.infoText}>{item.text}</Text>
        </View>
      );
    }

    if (item.kind === "files" && item.files) {
      return (
        <HudCard accent={macAccent.fg}>
          <Text style={styles.cardTitle}>{item.text}</Text>
          {item.files.length === 0 ? (
            <Text style={styles.mutedText}>No matching files found.</Text>
          ) : (
            <ListGroup>
              {item.files.slice(0, 6).map((f, idx, arr) => (
                <ListRow
                  key={f.path}
                  label={f.name}
                  subtitle={f.path}
                  left={
                    <Ionicons
                      name={f.isSensitive ? "lock-closed-outline" : "document-text-outline"}
                      size={17}
                      color={palette.fgMuted}
                    />
                  }
                  chevron
                  isLast={idx === arr.length - 1}
                  onPress={async () => {
                    if (f.isSensitive) {
                      const auth = await authenticateBiometric(`Unlock ${f.name}`);
                      if (!auth.ok) return;
                      const res = await macPilotApi.unlockSensitiveFile(f.path);
                      const base = await macPilotApi.getStreamUrl("");
                      const origin = base.split("/api/v1")[0];
                      await Linking.openURL(`${origin}${res.downloadUrl}`);
                      return;
                    }
                    const url = await macPilotApi.getStreamUrl(f.path);
                    await Linking.openURL(url);
                  }}
                />
              ))}
            </ListGroup>
          )}
        </HudCard>
      );
    }

    if (item.kind === "approval" && item.approval) {
      const a = item.approval;
      return (
        <View style={styles.approvalCard}>
          <View style={styles.approvalHeader}>
            <View style={styles.approvalIconBox}>
              <Ionicons name="shield-outline" size={16} color={palette.invertedFg} />
            </View>
            <Text style={styles.approvalKicker}>BIOMETRIC GATE · {a.category}</Text>
          </View>
          <Text style={styles.cardTitle}>{a.summary}</Text>
          <Text style={styles.mutedText}>{a.detail}</Text>
          <View style={styles.actionRow}>
            <View style={styles.flex1}>
              <Button
                label="Approve with Biometrics"
                variant="accent"
                size="sm"
                onPress={() => void handleApproval(a.id, true)}
              />
            </View>
            <Button
              label="Deny"
              variant="outline"
              size="sm"
              onPress={() => void handleApproval(a.id, false)}
            />
          </View>
        </View>
      );
    }

    if (item.kind === "task" && item.task) {
      const t = item.task;
      const logsOpen = Boolean(expandedLogs[t.id]);
      const diffOpen = Boolean(expandedDiffs[t.id]);
      const nextAgent: AgentId = t.assignedAgents.includes("agy") ? "opencode" : "agy";
      const isDone = t.status === "completed" || t.status === "failed" || t.status === "cancelled";

      return (
        <View style={styles.taskCard}>
          <View style={styles.taskHeader}>
            <View style={styles.taskHeaderLeft}>
              <View
                style={[
                  styles.taskStatusDot,
                  t.status === "running"
                    ? styles.dotRunning
                    : t.status === "completed"
                      ? styles.dotSuccess
                      : t.status === "failed"
                        ? styles.dotFail
                        : styles.dotIdle,
                ]}
              />
              <Text style={styles.taskHeaderText} numberOfLines={1}>
                {t.assignedAgents.join(" + ")} · {t.status}
              </Text>
            </View>
            {(t.status === "running" || t.status === "queued") && (
              <Pressable onPress={() => void macPilotApi.cancelTask(t.id)} hitSlop={11}>
                <Text style={styles.cancelLink}>Cancel</Text>
              </Pressable>
            )}
          </View>

          <View style={styles.taskBody}>
            {t.summary ? <Text style={styles.bodyText}>{t.summary}</Text> : null}
            {t.output ? (
              <View style={styles.sectionBlock}>
                <Pressable
                  onPress={() => setExpandedLogs((prev) => ({ ...prev, [t.id]: !prev[t.id] }))}
                >
                  <Text style={styles.toggleLink}>
                    {logsOpen ? "▾ Hide Terminal Output" : "▸ Show Terminal Output"}
                  </Text>
                </Pressable>
                <Text style={styles.monoBox} numberOfLines={logsOpen ? undefined : 8} selectable>
                  {t.output}
                </Text>
              </View>
            ) : null}
            {t.gitDiff ? (
              <View style={styles.sectionBlock}>
                <Pressable
                  onPress={() => setExpandedDiffs((prev) => ({ ...prev, [t.id]: !prev[t.id] }))}
                >
                  <Text style={styles.toggleLink}>
                    {diffOpen ? "▾ Hide Git Diff" : "▸ Show Git Diff"}
                  </Text>
                </Pressable>
                <DiffViewer diff={t.gitDiff} maxLines={diffOpen ? undefined : 5} />
              </View>
            ) : null}
            {isDone ? (
              <View style={styles.actionRow}>
                <Button
                  label={`Hand off → ${nextAgent}`}
                  variant="outline"
                  size="sm"
                  onPress={() => void handleHandoff(t.id, nextAgent)}
                />
              </View>
            ) : null}
          </View>
        </View>
      );
    }

    return null;
  };

  return (
    <View style={styles.root}>
      <View style={styles.feedWrap}>
        {loadingHistory && feed.length === 0 ? (
          <View style={styles.centerEmpty}>
            <LoadingState label="Loading session..." />
          </View>
        ) : (
          <FlatList
            ref={listRef}
            data={feed}
            keyExtractor={(item) => item.id}
            renderItem={renderItem}
            contentContainerStyle={feed.length === 0 ? styles.emptyListContent : styles.listContent}
            showsVerticalScrollIndicator={false}
            onContentSizeChange={() => listRef.current?.scrollToEnd({ animated: false })}
            ListFooterComponent={
              busy ? (
                <View style={styles.thinkingRow}>
                  <ActivityIndicator size="small" color={palette.fgMuted} />
                  <Text style={styles.thinkingText}>Thinking on Mac…</Text>
                </View>
              ) : null
            }
            ListEmptyComponent={
              <View style={styles.emptyWrap}>
                <View style={styles.emptyCenter}>
                  <View
                    style={[
                      styles.emptyLogo,
                      {
                        backgroundColor: macAccent.bg,
                        borderColor: macAccent.border,
                        borderWidth: 1,
                      },
                    ]}
                  >
                    <Ionicons name="terminal-outline" size={22} color={macAccent.fg} />
                  </View>
                  <Text style={styles.emptyTitle}>What can I help with?</Text>
                  {!wsConnected ? (
                    <Pressable onPress={onOpenDaemon} style={styles.connectPill}>
                      <Text style={styles.connectPillText}>
                        {daemonUrl ? "Mac offline · Check Settings →" : "Connect your Mac →"}
                      </Text>
                    </Pressable>
                  ) : null}
                </View>

                <View style={styles.suggestionGrid}>
                  {SUGGESTION_CHIPS.map((sp) => (
                    <HudCard
                      key={sp.title}
                      accent={macAccent.fg}
                      onPress={() => {
                        if (sp.fillOnly) {
                          setInput(sp.prompt);
                        } else {
                          void submitCommand(sp.prompt);
                        }
                      }}
                      style={styles.suggestionCard}
                    >
                      <Ionicons name={sp.icon} size={15} color={macAccent.fg} />
                      <Text style={styles.suggestionTitle} numberOfLines={1}>
                        {sp.title}
                      </Text>
                      <Text style={styles.suggestionSub} numberOfLines={1}>
                        {sp.subtitle}
                      </Text>
                    </HudCard>
                  ))}
                </View>
              </View>
            }
          />
        )}
      </View>

      {/* Two-row ChatGPT / Claude Composer */}
      <View style={styles.composerWrap}>
        <View style={styles.composerCard}>
          <TextInput
            style={styles.input}
            value={input}
            onChangeText={setInput}
            placeholder={
              !daemonUrl
                ? "Connect daemon in Settings first…"
                : recording
                  ? "Listening… release mic to send"
                  : transcribing
                    ? "Transcribing voice…"
                    : "Message Remote Mac…"
            }
            placeholderTextColor={palette.fgSubtle}
            multiline
            maxLength={4000}
            editable={Boolean(daemonUrl)}
          />

          <View style={styles.composerBottomRow}>
            <View style={styles.composerLeftTools}>
              <Pressable
                onPress={onOpenFiles}
                hitSlop={8}
                accessibilityLabel="Browse Mac files"
                style={({ pressed }) => [styles.toolIconBtn, pressed && styles.pressed]}
              >
                <Ionicons name="folder-outline" size={17} color={palette.fgMuted} />
              </Pressable>

              <Pressable
                onPress={onOpenAgentPicker}
                hitSlop={9}
                style={({ pressed }) => [styles.agentPillBtn, pressed && styles.pressed]}
              >
                <Text style={styles.agentPillText}>{preferredAgent ?? "Auto"}</Text>
                <Ionicons name="chevron-down" size={12} color={palette.fgMuted} />
              </Pressable>
            </View>

            <View style={styles.composerRightTools}>
              <Pressable
                style={[styles.micBtn, recording && styles.micBtnRecording]}
                onPressIn={() => void startVoiceRecord()}
                onPressOut={() => void stopVoiceRecord()}
                disabled={transcribing || busy || !daemonUrl}
                hitSlop={5}
              >
                <Ionicons
                  name={recording ? "stop-circle" : "mic-outline"}
                  size={18}
                  color={recording ? palette.invertedFg : palette.fg}
                />
              </Pressable>

              <Pressable
                style={[
                  styles.sendBtn,
                  (!input.trim() || busy || !daemonUrl) && styles.sendBtnDisabled,
                ]}
                onPress={() => void submitCommand()}
                disabled={!input.trim() || busy || !daemonUrl}
                hitSlop={5}
              >
                {busy ? (
                  <ActivityIndicator size="small" color={palette.invertedFg} />
                ) : (
                  <Ionicons name="arrow-up" size={17} color={palette.invertedFg} />
                )}
              </Pressable>
            </View>
          </View>
        </View>
      </View>
    </View>
  );
}

function createStyles(palette: ThemePalette) {
  const dangerSurface = palette.isDark ? "rgba(239, 68, 68, 0.14)" : "#FEF2F2";
  return StyleSheet.create({
    root: { flex: 1 },
    flex1: { flex: 1 },
    pressed: { opacity: 0.72 },
    feedWrap: { flex: 1 },
    centerEmpty: { flex: 1, alignItems: "center", justifyContent: "center", padding: 18 },
    listContent: { padding: 18, gap: 16, paddingBottom: 20 },
    emptyListContent: { flexGrow: 1, padding: 18, justifyContent: "space-between" },
    emptyWrap: { flex: 1, justifyContent: "space-between", paddingTop: 28, paddingBottom: 6 },
    emptyCenter: { alignItems: "center", gap: 12 },
    emptyLogo: {
      width: 46,
      height: 46,
      borderRadius: 14,
      backgroundColor: palette.invertedBg,
      alignItems: "center",
      justifyContent: "center",
    },
    emptyTitle: {
      fontSize: 22,
      fontWeight: "800",
      letterSpacing: -0.5,
      color: palette.fg,
    },
    connectPill: {
      paddingHorizontal: 13,
      paddingVertical: 7,
      borderRadius: 999,
      borderWidth: 1,
      borderColor: palette.borderStrong,
      backgroundColor: palette.surface,
    },
    connectPillText: {
      fontSize: 12.5,
      fontWeight: "600",
      color: palette.fgMuted,
    },
    suggestionGrid: {
      flexDirection: "row",
      flexWrap: "wrap",
      gap: 8,
    },
    suggestionCard: {
      flexBasis: "47%",
      flexGrow: 1,
      backgroundColor: palette.surface,
      borderWidth: 1,
      borderColor: palette.border,
      borderRadius: 14,
      paddingHorizontal: 13,
      paddingVertical: 11,
      gap: 3,
    },
    suggestionTitle: {
      fontSize: 13.5,
      fontWeight: "700",
      color: palette.fg,
      marginTop: 2,
    },
    suggestionSub: {
      fontSize: 11.5,
      color: palette.fgMuted,
    },
    userBubbleWrap: { alignItems: "flex-end" },
    userBubble: {
      maxWidth: "84%",
      backgroundColor: palette.invertedBg,
      borderRadius: 20,
      borderBottomRightRadius: 6,
      paddingHorizontal: 15,
      paddingVertical: 10,
    },
    userText: { color: palette.invertedFg, fontSize: 15, lineHeight: 21 },
    assistantBlock: {
      gap: 8,
    },
    assistantMeta: { flexDirection: "row", alignItems: "center", gap: 8 },
    assistantAvatar: {
      width: 22,
      height: 22,
      borderRadius: 7,
      backgroundColor: palette.invertedBg,
      alignItems: "center",
      justifyContent: "center",
    },
    agentLabel: { fontSize: 12.5, fontWeight: "700", color: palette.fg },
    copyBtn: {
      alignSelf: "flex-start",
      flexDirection: "row",
      alignItems: "center",
      gap: 4,
      paddingVertical: 2,
    },
    copyBtnText: { fontSize: 11.5, fontWeight: "600", color: palette.fgSubtle },
    thinkingRow: {
      flexDirection: "row",
      alignItems: "center",
      gap: 8,
      paddingTop: 4,
    },
    thinkingText: {
      fontSize: 13,
      fontWeight: "500",
      color: palette.fgMuted,
    },
    infoPill: {
      alignSelf: "center",
      backgroundColor: palette.surfaceAlt,
      borderColor: palette.border,
      borderWidth: 1,
      borderRadius: 999,
      paddingHorizontal: 12,
      paddingVertical: 6,
    },
    infoText: { fontSize: 12, color: palette.fgMuted },
    cardTitle: { fontSize: 14.5, fontWeight: "700", color: palette.fg },
    mutedText: { fontSize: 13, color: palette.fgMuted, lineHeight: 18 },
    bodyText: { fontSize: 14, color: palette.fg, lineHeight: 20 },
    approvalCard: {
      backgroundColor: dangerSurface,
      borderWidth: 1,
      borderColor: palette.danger,
      borderRadius: 16,
      padding: 14,
      gap: 8,
    },
    approvalHeader: {
      flexDirection: "row",
      alignItems: "center",
      gap: 8,
    },
    approvalIconBox: {
      width: 26,
      height: 26,
      borderRadius: 8,
      backgroundColor: palette.danger,
      alignItems: "center",
      justifyContent: "center",
    },
    approvalKicker: {
      fontFamily: MONO_FONT,
      fontSize: 10.5,
      fontWeight: "800",
      letterSpacing: 0.6,
      color: palette.danger,
      textTransform: "uppercase",
    },
    actionRow: { flexDirection: "row", gap: 8, marginTop: 4, alignItems: "center" },
    taskCard: {
      backgroundColor: palette.surface,
      borderWidth: 1,
      borderColor: palette.border,
      borderRadius: 16,
      overflow: "hidden",
    },
    taskHeader: {
      flexDirection: "row",
      alignItems: "center",
      justifyContent: "space-between",
      backgroundColor: palette.invertedBg,
      paddingHorizontal: 14,
      paddingVertical: 9,
    },
    taskHeaderLeft: {
      flex: 1,
      flexDirection: "row",
      alignItems: "center",
      gap: 7,
    },
    taskStatusDot: {
      width: 7,
      height: 7,
      borderRadius: 4,
    },
    dotRunning: { backgroundColor: palette.invertedFg },
    dotSuccess: { backgroundColor: palette.invertedFg },
    dotFail: { backgroundColor: palette.danger },
    dotIdle: { backgroundColor: palette.invertedFgMuted },
    taskHeaderText: {
      fontFamily: MONO_FONT,
      fontSize: 11.5,
      fontWeight: "700",
      color: palette.invertedFg,
    },
    cancelLink: {
      fontSize: 12,
      fontWeight: "700",
      color: palette.invertedFg,
      textDecorationLine: "underline",
    },
    taskBody: {
      padding: 14,
      gap: 10,
    },
    sectionBlock: { gap: 6 },
    toggleLink: { fontSize: 12.5, fontWeight: "600", color: palette.fgMuted },
    monoBox: {
      fontFamily: MONO_FONT,
      fontSize: 12,
      lineHeight: 17,
      color: palette.fg,
      backgroundColor: palette.surfaceAlt,
      borderColor: palette.border,
      borderWidth: 1,
      borderRadius: 10,
      padding: 10,
    },
    composerWrap: {
      paddingHorizontal: 14,
      paddingTop: 6,
      paddingBottom: 10,
      backgroundColor: palette.bg,
    },
    composerCard: {
      backgroundColor: palette.surface,
      borderWidth: 1,
      borderColor: palette.borderStrong,
      borderRadius: 22,
      paddingHorizontal: 14,
      paddingTop: 10,
      paddingBottom: 8,
      gap: 8,
      shadowColor: "#000000",
      shadowOpacity: 0.06,
      shadowRadius: 12,
      shadowOffset: { width: 0, height: 4 },
    },
    input: {
      maxHeight: 110,
      minHeight: 24,
      fontSize: 15,
      lineHeight: 21,
      color: palette.fg,
      padding: 0,
    },
    composerBottomRow: {
      flexDirection: "row",
      alignItems: "center",
      justifyContent: "space-between",
    },
    composerLeftTools: {
      flexDirection: "row",
      alignItems: "center",
      gap: 8,
    },
    toolIconBtn: {
      width: 32,
      height: 32,
      borderRadius: 16,
      backgroundColor: palette.surfaceAlt,
      alignItems: "center",
      justifyContent: "center",
    },
    agentPillBtn: {
      flexDirection: "row",
      alignItems: "center",
      gap: 4,
      paddingHorizontal: 10,
      paddingVertical: 6,
      borderRadius: 999,
      backgroundColor: palette.surfaceAlt,
    },
    agentPillText: {
      fontSize: 12,
      fontWeight: "600",
      color: palette.fg,
    },
    composerRightTools: {
      flexDirection: "row",
      alignItems: "center",
      gap: 8,
    },
    micBtn: {
      width: 34,
      height: 34,
      borderRadius: 17,
      backgroundColor: palette.surfaceAlt,
      alignItems: "center",
      justifyContent: "center",
    },
    micBtnRecording: { backgroundColor: palette.danger },
    sendBtn: {
      width: 34,
      height: 34,
      borderRadius: 17,
      backgroundColor: palette.invertedBg,
      alignItems: "center",
      justifyContent: "center",
    },
    sendBtnDisabled: { opacity: 0.3 },
  });
}
