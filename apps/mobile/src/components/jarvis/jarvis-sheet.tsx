import { Ionicons } from "@expo/vector-icons";
import { useState } from "react";
import {
  KeyboardAvoidingView,
  Modal,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  Switch,
  Text,
  View,
} from "react-native";
import { type JarvisProvider, NVIDIA_DEFAULT_MODELS } from "../../lib/jarvis/llm-client";
import { useJarvisStore } from "../../state/jarvis-store";
import { MONO_FONT, useThemePalette, useThemedStyles } from "../../theme/bw";
import type { ThemePalette } from "../../theme/themes";
import { ModalSafeArea } from "../primitives";
import { Badge, Button, Input, Select } from "../ui";

const QUICK_PROMPTS = [
  "Today summary",
  "Start focus 25m",
  "Log 250ml water",
  "What's open on my mac?",
] as const;

const PROVIDER_OPTIONS: { value: JarvisProvider; label: string; subtitle: string }[] = [
  { value: "nvidia", label: "NVIDIA NIM", subtitle: "Bring your own NVIDIA API key" },
  { value: "ollama", label: "Ollama (Local)", subtitle: "Self-hosted / local network model" },
  { value: "offline", label: "Offline Rules", subtitle: "100% deterministic, zero network" },
];

export function JarvisSheet() {
  const styles = useThemedStyles(createStyles);
  const palette = useThemePalette();

  const open = useJarvisStore((s) => s.open);
  const busy = useJarvisStore((s) => s.busy);
  const config = useJarvisStore((s) => s.config);
  const messages = useJarvisStore((s) => s.messages);
  const setOpen = useJarvisStore((s) => s.setOpen);
  const updateConfig = useJarvisStore((s) => s.updateConfig);
  const clearMessages = useJarvisStore((s) => s.clearMessages);
  const sendMessage = useJarvisStore((s) => s.sendMessage);
  const approvePendingTool = useJarvisStore((s) => s.approvePendingTool);
  const denyPendingTool = useJarvisStore((s) => s.denyPendingTool);

  const [draft, setDraft] = useState("");
  const [settingsOpen, setSettingsOpen] = useState(false);

  if (!open) return null;

  const providerLabel =
    config.provider === "nvidia"
      ? "NVIDIA NIM"
      : config.provider === "ollama"
        ? "Ollama"
        : "Offline";

  function submitDraft(overrideText?: string) {
    const text = (overrideText ?? draft).trim();
    if (!text) return;
    if (!overrideText) setDraft("");
    void sendMessage(text);
  }

  return (
    <Modal
      visible
      animationType="slide"
      presentationStyle="pageSheet"
      onRequestClose={() => setOpen(false)}
    >
      <ModalSafeArea>
        <KeyboardAvoidingView
          style={styles.flex}
          behavior={Platform.OS === "ios" ? "padding" : undefined}
        >
          <View style={styles.container}>
            <View style={styles.header}>
              <View style={styles.headerLeft}>
                <View style={[styles.orbBadge, { backgroundColor: palette.invertedBg }]}>
                  <Ionicons name="sparkles" size={14} color={palette.invertedFg} />
                </View>
                <Text style={styles.headerTitle}>Jarvis</Text>
                <Badge label={providerLabel} />
              </View>
              <View style={styles.headerActions}>
                <Pressable
                  onPress={() => setSettingsOpen((v) => !v)}
                  hitSlop={10}
                  accessibilityLabel="Jarvis provider settings"
                >
                  <Ionicons
                    name={settingsOpen ? "chatbubble-outline" : "options-outline"}
                    size={20}
                    color={palette.fg}
                  />
                </Pressable>
                <Pressable
                  onPress={clearMessages}
                  hitSlop={10}
                  accessibilityLabel="Clear Jarvis chat"
                >
                  <Ionicons name="trash-outline" size={19} color={palette.fgMuted} />
                </Pressable>
                <Pressable onPress={() => setOpen(false)} hitSlop={10} accessibilityLabel="Close">
                  <Ionicons name="close" size={22} color={palette.fg} />
                </Pressable>
              </View>
            </View>

            {settingsOpen ? (
              <ScrollView contentContainerStyle={styles.settingsBody}>
                <Select
                  label="AI Provider"
                  value={config.provider}
                  options={PROVIDER_OPTIONS}
                  onChange={(provider) => void updateConfig({ provider })}
                />

                {config.provider === "nvidia" ? (
                  <>
                    <Input
                      label="NVIDIA NIM API Key"
                      value={config.nvidiaApiKey}
                      onChangeText={(nvidiaApiKey) => void updateConfig({ nvidiaApiKey })}
                      placeholder="nvapi-..."
                      secureTextEntry
                      autoCapitalize="none"
                      autoCorrect={false}
                    />
                    <Select
                      label="NVIDIA Model"
                      value={config.nvidiaModel}
                      options={NVIDIA_DEFAULT_MODELS.map((m) => ({ value: m, label: m }))}
                      onChange={(nvidiaModel) => void updateConfig({ nvidiaModel })}
                    />
                  </>
                ) : null}

                {config.provider === "ollama" ? (
                  <>
                    <Input
                      label="Ollama Base URL"
                      value={config.ollamaUrl}
                      onChangeText={(ollamaUrl) => void updateConfig({ ollamaUrl })}
                      placeholder="http://127.0.0.1:11434"
                      autoCapitalize="none"
                      autoCorrect={false}
                    />
                    <Input
                      label="Ollama Model"
                      value={config.ollamaModel}
                      onChangeText={(ollamaModel) => void updateConfig({ ollamaModel })}
                      placeholder="llama3.2"
                      autoCapitalize="none"
                      autoCorrect={false}
                    />
                  </>
                ) : null}

                <View style={styles.switchRow}>
                  <View style={styles.flex}>
                    <Text style={styles.switchTitle}>Auto-approve Tier 2 actions</Text>
                    <Text style={styles.switchSub}>
                      Tier 1 reads always auto-run; Tier 3 shell/AppleScript always asks.
                    </Text>
                  </View>
                  <Switch
                    value={config.autoApproveTier2}
                    onValueChange={(autoApproveTier2) => void updateConfig({ autoApproveTier2 })}
                    trackColor={{ false: palette.border, true: palette.accent }}
                    thumbColor={palette.bg}
                  />
                </View>

                <Button label="Back to Chat" onPress={() => setSettingsOpen(false)} />
              </ScrollView>
            ) : (
              <>
                <ScrollView
                  style={styles.flex}
                  contentContainerStyle={styles.chatBody}
                  keyboardShouldPersistTaps="handled"
                >
                  {messages.length === 0 ? (
                    <View style={styles.emptyState}>
                      <Text style={styles.emptyTitle}>Ask Jarvis anything</Text>
                      <Text style={styles.emptySub}>
                        Control Spine modules offline or run coding agents & desktop actions on your
                        Mac. Vault secrets always stay isolated.
                      </Text>
                      <View style={styles.chipRow}>
                        {QUICK_PROMPTS.map((prompt) => (
                          <Pressable
                            key={prompt}
                            onPress={() => submitDraft(prompt)}
                            style={styles.chip}
                          >
                            <Text style={styles.chipText}>{prompt}</Text>
                          </Pressable>
                        ))}
                      </View>
                    </View>
                  ) : (
                    messages.map((msg) => {
                      const isUser = msg.role === "user";
                      return (
                        <View
                          key={msg.id}
                          style={[styles.msgBubble, isUser ? styles.userBubble : styles.botBubble]}
                        >
                          <Text style={[styles.msgText, isUser && styles.userMsgText]}>
                            {msg.content}
                          </Text>

                          {msg.toolCall ? (
                            <View style={styles.toolCard}>
                              <View style={styles.toolHeader}>
                                <Text style={styles.toolTier}>{msg.toolTierLabel ?? "Action"}</Text>
                                <Text style={styles.toolStatus}>{msg.toolStatus ?? "pending"}</Text>
                              </View>
                              {msg.toolTierReason ? (
                                <Text style={styles.toolReason}>{msg.toolTierReason}</Text>
                              ) : null}

                              {msg.toolStatus === "pending" ? (
                                <View style={styles.approvalActions}>
                                  <View style={styles.flex}>
                                    <Button
                                      label="Approve"
                                      size="sm"
                                      onPress={() => void approvePendingTool(msg.id)}
                                    />
                                  </View>
                                  <View style={styles.flex}>
                                    <Button
                                      label="Deny"
                                      size="sm"
                                      variant="secondary"
                                      onPress={() => denyPendingTool(msg.id)}
                                    />
                                  </View>
                                </View>
                              ) : null}

                              {msg.toolOutput ? (
                                <Text style={styles.toolOutput}>{msg.toolOutput}</Text>
                              ) : null}

                              {msg.agentOutput ? (
                                <View style={styles.agentLogBox}>
                                  <Text style={styles.agentLogLabel}>Agent Output</Text>
                                  <Text style={styles.agentLogText}>{msg.agentOutput}</Text>
                                </View>
                              ) : null}
                            </View>
                          ) : null}
                        </View>
                      );
                    })
                  )}
                </ScrollView>

                <View style={styles.composer}>
                  <View style={styles.flex}>
                    <Input
                      value={draft}
                      onChangeText={setDraft}
                      placeholder="Ask Jarvis to act on Spine or Mac..."
                      returnKeyType="send"
                      onSubmitEditing={() => submitDraft()}
                    />
                  </View>
                  <Pressable
                    onPress={() => submitDraft()}
                    disabled={busy || !draft.trim()}
                    style={[
                      styles.sendBtn,
                      { backgroundColor: palette.invertedBg },
                      (busy || !draft.trim()) && styles.sendBtnDisabled,
                    ]}
                  >
                    <Ionicons
                      name={busy ? "hourglass-outline" : "arrow-up"}
                      size={18}
                      color={palette.invertedFg}
                    />
                  </Pressable>
                </View>
              </>
            )}
          </View>
        </KeyboardAvoidingView>
      </ModalSafeArea>
    </Modal>
  );
}

const createStyles = (palette: ThemePalette) =>
  StyleSheet.create({
    flex: { flex: 1 },
    container: {
      flex: 1,
      backgroundColor: palette.bg,
    },
    header: {
      flexDirection: "row",
      alignItems: "center",
      justifyContent: "space-between",
      paddingHorizontal: 16,
      paddingVertical: 12,
      borderBottomWidth: StyleSheet.hairlineWidth,
      borderBottomColor: palette.border,
    },
    headerLeft: {
      flexDirection: "row",
      alignItems: "center",
      gap: 8,
    },
    orbBadge: {
      width: 26,
      height: 26,
      borderRadius: 13,
      alignItems: "center",
      justifyContent: "center",
    },
    headerTitle: {
      color: palette.fg,
      fontSize: 17,
      fontWeight: "700",
    },
    headerActions: {
      flexDirection: "row",
      alignItems: "center",
      gap: 14,
    },
    settingsBody: {
      padding: 16,
      gap: 14,
    },
    switchRow: {
      flexDirection: "row",
      alignItems: "center",
      gap: 12,
      backgroundColor: palette.surface,
      borderWidth: 1,
      borderColor: palette.border,
      borderRadius: 12,
      padding: 14,
    },
    switchTitle: {
      color: palette.fg,
      fontSize: 14,
      fontWeight: "600",
    },
    switchSub: {
      color: palette.fgMuted,
      fontSize: 12,
      marginTop: 2,
    },
    chatBody: {
      padding: 16,
      gap: 12,
    },
    emptyState: {
      paddingTop: 24,
      gap: 10,
    },
    emptyTitle: {
      color: palette.fg,
      fontSize: 20,
      fontWeight: "700",
    },
    emptySub: {
      color: palette.fgMuted,
      fontSize: 14,
      lineHeight: 20,
    },
    chipRow: {
      flexDirection: "row",
      flexWrap: "wrap",
      gap: 8,
      marginTop: 8,
    },
    chip: {
      borderWidth: 1,
      borderColor: palette.border,
      borderRadius: 999,
      paddingHorizontal: 12,
      paddingVertical: 7,
      backgroundColor: palette.surface,
    },
    chipText: {
      color: palette.fg,
      fontSize: 12,
      fontWeight: "600",
    },
    msgBubble: {
      borderRadius: 14,
      padding: 12,
      maxWidth: "92%",
      gap: 8,
    },
    userBubble: {
      alignSelf: "flex-end",
      backgroundColor: palette.invertedBg,
    },
    botBubble: {
      alignSelf: "flex-start",
      backgroundColor: palette.surface,
      borderWidth: 1,
      borderColor: palette.border,
    },
    msgText: {
      color: palette.fg,
      fontSize: 14,
      lineHeight: 20,
    },
    userMsgText: {
      color: palette.invertedFg,
    },
    toolCard: {
      backgroundColor: palette.bg,
      borderWidth: 1,
      borderColor: palette.border,
      borderRadius: 10,
      padding: 10,
      gap: 8,
    },
    toolHeader: {
      flexDirection: "row",
      justifyContent: "space-between",
      alignItems: "center",
    },
    toolTier: {
      color: palette.fg,
      fontFamily: MONO_FONT,
      fontSize: 11,
      fontWeight: "600",
    },
    toolStatus: {
      color: palette.fgMuted,
      fontFamily: MONO_FONT,
      fontSize: 11,
      textTransform: "uppercase",
    },
    toolReason: {
      color: palette.fgMuted,
      fontSize: 12,
    },
    approvalActions: {
      flexDirection: "row",
      gap: 8,
    },
    toolOutput: {
      color: palette.fg,
      fontFamily: MONO_FONT,
      fontSize: 12,
    },
    agentLogBox: {
      backgroundColor: palette.surface,
      borderWidth: 1,
      borderColor: palette.border,
      borderRadius: 8,
      padding: 8,
      gap: 4,
    },
    agentLogLabel: {
      color: palette.fgMuted,
      fontFamily: MONO_FONT,
      fontSize: 10,
      textTransform: "uppercase",
    },
    agentLogText: {
      color: palette.fg,
      fontFamily: MONO_FONT,
      fontSize: 11,
      lineHeight: 16,
    },
    composer: {
      flexDirection: "row",
      alignItems: "flex-end",
      gap: 8,
      paddingHorizontal: 14,
      paddingVertical: 10,
      borderTopWidth: StyleSheet.hairlineWidth,
      borderTopColor: palette.border,
      backgroundColor: palette.bg,
    },
    sendBtn: {
      width: 42,
      height: 42,
      borderRadius: 21,
      alignItems: "center",
      justifyContent: "center",
      marginBottom: 2,
    },
    sendBtnDisabled: {
      opacity: 0.4,
    },
  });
