import { Ionicons } from "@expo/vector-icons";
import { useEffect, useRef, useState } from "react";
import {
  Animated,
  Easing,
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
import { subscribeVoiceEvents } from "../../../modules/spine-system-hooks";
import {
  type JarvisProvider,
  NVIDIA_DEFAULT_MODELS,
  fetchNvidiaModels,
  fetchOllamaModels,
} from "../../lib/jarvis/llm-client";
import { useJarvisStore } from "../../state/jarvis-store";
import { useMacPilotStore } from "../../state/mac-pilot-store";
import { MONO_FONT, useThemePalette, useThemedStyles } from "../../theme/bw";
import type { ThemePalette } from "../../theme/themes";
import { ModalSafeArea } from "../primitives";
import { Badge, Button, Input, Select } from "../ui";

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
  const muted = useJarvisStore((s) => s.muted);
  const voicePhase = useJarvisStore((s) => s.voicePhase);
  const liveTranscript = useJarvisStore((s) => s.liveTranscript);
  const voiceRms = useJarvisStore((s) => s.voiceRms);
  const lastError = useJarvisStore((s) => s.lastError);
  const availableVoices = useJarvisStore((s) => s.availableVoices);
  const config = useJarvisStore((s) => s.config);
  const messages = useJarvisStore((s) => s.messages);

  const setOpen = useJarvisStore((s) => s.setOpen);
  const toggleMute = useJarvisStore((s) => s.toggleMute);
  const updateConfig = useJarvisStore((s) => s.updateConfig);
  const speakReply = useJarvisStore((s) => s.speakReply);
  const startListening = useJarvisStore((s) => s.startListening);
  const stopListening = useJarvisStore((s) => s.stopListening);
  const cancelThinking = useJarvisStore((s) => s.cancelThinking);
  const sendMessage = useJarvisStore((s) => s.sendMessage);
  const approvePendingTool = useJarvisStore((s) => s.approvePendingTool);
  const denyPendingTool = useJarvisStore((s) => s.denyPendingTool);

  const [settingsOpen, setSettingsOpen] = useState(false);
  const [keyboardOpen, setKeyboardOpen] = useState(false);
  const [draft, setDraft] = useState("");
  const [liveModels, setLiveModels] = useState<string[]>([]);
  const [fetchingModels, setFetchingModels] = useState(false);
  const [modelFetchNote, setModelFetchNote] = useState<string | null>(null);
  const macDaemonUrl = useMacPilotStore((s) => s.daemonUrl);

  const pulseAnim = useRef(new Animated.Value(1)).current;

  useEffect(() => {
    if (!open) return;
    const unsub = subscribeVoiceEvents({
      onPartial: (text) => useJarvisStore.getState().handleVoicePartial(text),
      onResult: (text) => void useJarvisStore.getState().handleVoiceFinal(text),
      onRms: (rms) => useJarvisStore.getState().handleVoiceRms(rms),
      onError: (msg) => useJarvisStore.getState().handleVoiceError(msg),
      onTtsDone: () => useJarvisStore.getState().handleTtsDone(),
    });
    void useJarvisStore.getState().startListening();
    return () => {
      unsub();
    };
  }, [open]);

  useEffect(() => {
    if (voicePhase === "listening" || voicePhase === "speaking" || voicePhase === "thinking") {
      const targetScale = voicePhase === "listening" ? 1.08 + voiceRms * 0.24 : 1.14;
      const loop = Animated.loop(
        Animated.sequence([
          Animated.timing(pulseAnim, {
            toValue: targetScale,
            duration: voicePhase === "thinking" ? 500 : 750,
            easing: Easing.inOut(Easing.ease),
            useNativeDriver: true,
          }),
          Animated.timing(pulseAnim, {
            toValue: 1,
            duration: voicePhase === "thinking" ? 500 : 750,
            easing: Easing.inOut(Easing.ease),
            useNativeDriver: true,
          }),
        ]),
      );
      loop.start();
      return () => loop.stop();
    }
    pulseAnim.setValue(1);
    return undefined;
  }, [pulseAnim, voicePhase, voiceRms]);

  if (!open) return null;

  const providerLabel =
    config.provider === "nvidia"
      ? "NVIDIA NIM"
      : config.provider === "ollama"
        ? "Ollama"
        : "Offline";

  const latestUser = [...messages].reverse().find((m) => m.role === "user");
  const latestBot = [...messages].reverse().find((m) => m.role === "assistant");
  const pendingApproval = [...messages]
    .reverse()
    .find((m) => m.role === "assistant" && m.toolStatus === "pending");

  const statusText =
    voicePhase === "listening"
      ? "Listening..."
      : voicePhase === "thinking"
        ? "Thinking..."
        : voicePhase === "speaking"
          ? "Speaking..."
          : voicePhase === "awaiting_approval"
            ? 'Say "yes" or tap Approve'
            : "Tap to talk";

  const orbIcon: keyof typeof Ionicons.glyphMap =
    voicePhase === "listening"
      ? "mic"
      : voicePhase === "speaking"
        ? "volume-high"
        : voicePhase === "thinking"
          ? "ellipsis-horizontal"
          : "mic-outline";

  function handleOrbPress() {
    if (voicePhase === "listening") {
      void stopListening();
    } else if (voicePhase === "thinking") {
      cancelThinking();
    } else {
      void startListening();
    }
  }

  function submitDraft() {
    const text = draft.trim();
    if (!text) return;
    setDraft("");
    setKeyboardOpen(false);
    void sendMessage(text);
  }

  async function handleFetchModels() {
    setFetchingModels(true);
    setModelFetchNote(null);
    try {
      const models =
        config.provider === "nvidia"
          ? await fetchNvidiaModels(config.nvidiaApiKey)
          : await fetchOllamaModels(config.ollamaUrl, macDaemonUrl);
      setLiveModels(models);
      if (models.length === 0) {
        setModelFetchNote("No models returned.");
      } else {
        setModelFetchNote(`Loaded ${models.length} live models.`);
        if (config.provider === "nvidia" && !models.includes(config.nvidiaModel)) {
          await updateConfig({ nvidiaModel: models[0] });
        } else if (config.provider === "ollama" && !models.includes(config.ollamaModel)) {
          await updateConfig({ ollamaModel: models[0] });
        }
      }
    } catch (err) {
      setModelFetchNote(err instanceof Error ? err.message : "Failed to fetch models.");
    } finally {
      setFetchingModels(false);
    }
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
                <Text style={styles.headerTitle}>Cortex</Text>
                <Badge label={providerLabel} />
              </View>
              <View style={styles.headerActions}>
                <Pressable
                  onPress={toggleMute}
                  hitSlop={10}
                  accessibilityLabel={muted ? "Unmute Cortex" : "Mute Cortex"}
                >
                  <Ionicons
                    name={muted ? "volume-mute-outline" : "volume-high-outline"}
                    size={20}
                    color={muted ? palette.fgMuted : palette.fg}
                  />
                </Pressable>
                <Pressable
                  onPress={() => setSettingsOpen((v) => !v)}
                  hitSlop={10}
                  accessibilityLabel="Cortex provider settings"
                >
                  <Ionicons
                    name={settingsOpen ? "mic-outline" : "options-outline"}
                    size={20}
                    color={palette.fg}
                  />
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
                      options={(liveModels.length > 0
                        ? liveModels
                        : [...NVIDIA_DEFAULT_MODELS]
                      ).map((m) => ({ value: m, label: m }))}
                      onChange={(nvidiaModel) => void updateConfig({ nvidiaModel })}
                    />
                    <Button
                      label={fetchingModels ? "Fetching..." : "Fetch Live Models"}
                      size="sm"
                      variant="outline"
                      loading={fetchingModels}
                      onPress={() => void handleFetchModels()}
                    />
                    {modelFetchNote ? <Text style={styles.switchSub}>{modelFetchNote}</Text> : null}
                  </>
                ) : null}

                {config.provider === "ollama" ? (
                  <>
                    <Input
                      label="Ollama Base URL"
                      value={config.ollamaUrl}
                      onChangeText={(ollamaUrl) => void updateConfig({ ollamaUrl })}
                      placeholder="Leave default to proxy via Remote Mac"
                      autoCapitalize="none"
                      autoCorrect={false}
                    />
                    <Select
                      label="Ollama Model"
                      value={config.ollamaModel}
                      options={(liveModels.length > 0
                        ? liveModels
                        : [config.ollamaModel || "llama3.2", "qwen2.5-coder:7b", "mistral"]
                      )
                        .filter((v, i, arr) => arr.indexOf(v) === i)
                        .map((m) => ({ value: m, label: m }))}
                      onChange={(ollamaModel) => void updateConfig({ ollamaModel })}
                    />
                    <Button
                      label={fetchingModels ? "Fetching..." : "Fetch Mac Ollama Models"}
                      size="sm"
                      variant="outline"
                      loading={fetchingModels}
                      onPress={() => void handleFetchModels()}
                    />
                    {modelFetchNote ? <Text style={styles.switchSub}>{modelFetchNote}</Text> : null}
                  </>
                ) : null}

                <View style={styles.switchRow}>
                  <View style={styles.flex}>
                    <Text style={styles.switchTitle}>Auto-approve Tier 2 actions</Text>
                    <Text style={styles.switchSub}>
                      Tier 1 reads auto-run; Tier 3 shell & AppleScript always ask.
                    </Text>
                  </View>
                  <Switch
                    value={config.autoApproveTier2}
                    onValueChange={(autoApproveTier2) => void updateConfig({ autoApproveTier2 })}
                    trackColor={{ false: palette.border, true: palette.accent }}
                    thumbColor={palette.bg}
                  />
                </View>

                <Select
                  label="Cortex Voice"
                  value={config.voiceId}
                  options={[
                    { value: "", label: "System Default" },
                    ...availableVoices.map((v) => ({ value: v.id, label: v.name })),
                  ]}
                  onChange={(voiceId) => void updateConfig({ voiceId })}
                />
                <Button
                  label="Preview Voice"
                  size="sm"
                  variant="outline"
                  onPress={() => void speakReply("Hi, I'm Cortex. Ready whenever you are.")}
                />

                <Button label="Back to Voice" onPress={() => setSettingsOpen(false)} />
              </ScrollView>
            ) : (
              <View style={styles.voiceStage}>
                <View style={styles.orbSection}>
                  <View style={styles.orbContainer}>
                    <Animated.View
                      style={[
                        styles.orbHalo,
                        {
                          borderColor:
                            voicePhase === "listening" ? palette.accent : palette.borderStrong,
                          transform: [{ scale: pulseAnim }],
                        },
                      ]}
                    />
                    <Pressable
                      onPress={handleOrbPress}
                      accessibilityLabel="Cortex voice button"
                      style={({ pressed }) => [
                        styles.orbCore,
                        {
                          backgroundColor:
                            voicePhase === "listening" ? palette.accent : palette.invertedBg,
                        },
                        pressed && styles.orbPressed,
                      ]}
                    >
                      <Ionicons name={orbIcon} size={42} color={palette.invertedFg} />
                    </Pressable>
                  </View>

                  <Text style={styles.statusLabel}>{statusText}</Text>

                  {lastError ? <Text style={styles.errorText}>{lastError}</Text> : null}
                </View>

                <ScrollView
                  style={styles.resultScroll}
                  contentContainerStyle={styles.resultContent}
                  showsVerticalScrollIndicator={false}
                >
                  {liveTranscript || latestUser ? (
                    <Text style={styles.transcriptText} numberOfLines={3}>
                      “{liveTranscript || latestUser?.content}”
                    </Text>
                  ) : (
                    <Text style={styles.hintText}>
                      Try “Start focus 25 minutes”, “Find notes on my Mac”, or “Add task review PR”.
                    </Text>
                  )}

                  {latestBot ? (
                    <View style={styles.replyBox}>
                      <Text style={styles.replyText}>
                        {latestBot.toolOutput || latestBot.content}
                      </Text>
                    </View>
                  ) : null}

                  {pendingApproval ? (
                    <View style={styles.actionCard}>
                      <Text style={styles.actionTier}>
                        {pendingApproval.toolTierLabel ?? "Approval Required"}
                      </Text>
                      {pendingApproval.toolTierReason ? (
                        <Text style={styles.actionReason}>{pendingApproval.toolTierReason}</Text>
                      ) : null}
                      <View style={styles.approvalButtons}>
                        <View style={styles.flex}>
                          <Button
                            label="Approve"
                            size="sm"
                            onPress={() => void approvePendingTool(pendingApproval.id)}
                          />
                        </View>
                        <View style={styles.flex}>
                          <Button
                            label="Deny"
                            size="sm"
                            variant="secondary"
                            onPress={() => denyPendingTool(pendingApproval.id)}
                          />
                        </View>
                      </View>
                    </View>
                  ) : null}

                  {latestBot?.files && latestBot.files.length > 0 ? (
                    <View style={styles.actionCard}>
                      <Text style={styles.actionTier}>Mac Files</Text>
                      {latestBot.files.map((file) => (
                        <View key={file.path} style={styles.fileRow}>
                          <Ionicons
                            name={file.isDir ? "folder-outline" : "document-outline"}
                            size={15}
                            color={palette.fgMuted}
                          />
                          <Text style={styles.fileName} numberOfLines={1}>
                            {file.name}
                          </Text>
                        </View>
                      ))}
                    </View>
                  ) : null}

                  {latestBot?.agentOutput ? (
                    <View style={styles.actionCard}>
                      <Text style={styles.actionTier}>Agent Output</Text>
                      <Text style={styles.agentLog}>{latestBot.agentOutput}</Text>
                    </View>
                  ) : null}
                </ScrollView>

                {keyboardOpen ? (
                  <View style={styles.composer}>
                    <View style={styles.flex}>
                      <Input
                        value={draft}
                        onChangeText={setDraft}
                        placeholder="Type silently to Cortex..."
                        returnKeyType="send"
                        autoFocus
                        onSubmitEditing={submitDraft}
                      />
                    </View>
                    <Pressable
                      onPress={submitDraft}
                      disabled={busy || !draft.trim()}
                      style={[
                        styles.sendBtn,
                        { backgroundColor: palette.invertedBg },
                        (busy || !draft.trim()) && styles.sendBtnDisabled,
                      ]}
                    >
                      <Ionicons name="arrow-up" size={18} color={palette.invertedFg} />
                    </Pressable>
                  </View>
                ) : (
                  <View style={styles.bottomCorner}>
                    <Pressable
                      onPress={() => setKeyboardOpen(true)}
                      hitSlop={10}
                      accessibilityLabel="Type instead"
                      style={styles.keyboardBtn}
                    >
                      <Ionicons name="keypad-outline" size={18} color={palette.fgMuted} />
                    </Pressable>
                  </View>
                )}
              </View>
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
      paddingHorizontal: 18,
      paddingVertical: 12,
    },
    headerLeft: {
      flexDirection: "row",
      alignItems: "center",
      gap: 8,
    },
    headerTitle: {
      color: palette.fg,
      fontSize: 18,
      fontWeight: "700",
    },
    headerActions: {
      flexDirection: "row",
      alignItems: "center",
      gap: 16,
    },
    settingsBody: {
      padding: 18,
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
    voiceStage: {
      flex: 1,
      paddingHorizontal: 20,
      paddingBottom: 14,
    },
    orbSection: {
      alignItems: "center",
      justifyContent: "center",
      paddingTop: 28,
      paddingBottom: 18,
      gap: 16,
    },
    orbContainer: {
      width: 170,
      height: 170,
      alignItems: "center",
      justifyContent: "center",
    },
    orbHalo: {
      position: "absolute",
      width: 152,
      height: 152,
      borderRadius: 76,
      borderWidth: 2,
      opacity: 0.45,
    },
    orbCore: {
      width: 118,
      height: 118,
      borderRadius: 59,
      alignItems: "center",
      justifyContent: "center",
    },
    orbPressed: {
      opacity: 0.85,
    },
    statusLabel: {
      color: palette.fg,
      fontSize: 16,
      fontWeight: "600",
      letterSpacing: 0.2,
    },
    errorText: {
      color: palette.danger,
      fontSize: 12,
      textAlign: "center",
    },
    resultScroll: {
      flex: 1,
    },
    resultContent: {
      gap: 12,
      paddingBottom: 12,
    },
    transcriptText: {
      color: palette.fgMuted,
      fontSize: 15,
      textAlign: "center",
      lineHeight: 22,
    },
    hintText: {
      color: palette.fgMuted,
      fontSize: 13,
      textAlign: "center",
      lineHeight: 20,
      paddingHorizontal: 12,
    },
    replyBox: {
      backgroundColor: palette.surface,
      borderWidth: 1,
      borderColor: palette.border,
      borderRadius: 14,
      padding: 14,
    },
    replyText: {
      color: palette.fg,
      fontSize: 15,
      lineHeight: 22,
      textAlign: "center",
    },
    actionCard: {
      backgroundColor: palette.surface,
      borderWidth: 1,
      borderColor: palette.border,
      borderRadius: 12,
      padding: 12,
      gap: 8,
    },
    actionTier: {
      color: palette.fg,
      fontFamily: MONO_FONT,
      fontSize: 11,
      fontWeight: "600",
    },
    actionReason: {
      color: palette.fgMuted,
      fontSize: 13,
    },
    approvalButtons: {
      flexDirection: "row",
      gap: 8,
    },
    fileRow: {
      flexDirection: "row",
      alignItems: "center",
      gap: 8,
    },
    fileName: {
      flex: 1,
      color: palette.fg,
      fontFamily: MONO_FONT,
      fontSize: 12,
    },
    agentLog: {
      color: palette.fg,
      fontFamily: MONO_FONT,
      fontSize: 11,
      lineHeight: 16,
    },
    bottomCorner: {
      alignItems: "flex-end",
      paddingTop: 4,
    },
    keyboardBtn: {
      width: 38,
      height: 38,
      borderRadius: 19,
      borderWidth: 1,
      borderColor: palette.border,
      backgroundColor: palette.surface,
      alignItems: "center",
      justifyContent: "center",
    },
    composer: {
      flexDirection: "row",
      alignItems: "flex-end",
      gap: 8,
      paddingTop: 8,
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
