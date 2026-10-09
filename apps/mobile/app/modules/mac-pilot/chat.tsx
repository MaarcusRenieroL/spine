import { Ionicons } from "@expo/vector-icons";
import { useRouter } from "expo-router";
import { useState } from "react";
import { Modal, Pressable, StyleSheet, Text, View } from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import { Screen } from "../../../src/components/primitives";
import type { AgentId } from "../../../src/lib/mac-pilot/types";
import { CommandTab } from "../../../src/screens/mac-pilot/command-tab";
import { useMacPilotStore } from "../../../src/state/mac-pilot-store";
import { useThemePalette, useThemedStyles } from "../../../src/theme/bw";
import type { ThemePalette } from "../../../src/theme/themes";

const AGENT_CHOICES: ReadonlyArray<{ id: AgentId | null; label: string; desc: string }> = [
  { id: null, label: "Auto", desc: "Smart routing across available agents" },
  { id: "agy", label: "agy", desc: "Antigravity coding & workspace agent" },
  { id: "opencode", label: "opencode", desc: "OpenCode terminal coding agent" },
  { id: "gemini", label: "gemini", desc: "Gemini CLI search & reasoning" },
  { id: "ollama", label: "ollama", desc: "100% offline local private inference" },
];

export default function RemoteMacChatScreen() {
  const styles = useThemedStyles(createStyles);
  const router = useRouter();
  const palette = useThemePalette();
  const [agentSheetOpen, setAgentSheetOpen] = useState(false);

  const activeProjectId = useMacPilotStore((s) => s.activeProjectId);
  const activeAgyConversationId = useMacPilotStore((s) => s.activeAgyConversationId);
  const activeAgyTitle = useMacPilotStore((s) => s.activeAgyTitle);
  const activeGlobalThreadId = useMacPilotStore((s) => s.activeGlobalThreadId);
  const globalThreads = useMacPilotStore((s) => s.globalThreads);
  const preferredAgent = useMacPilotStore((s) => s.preferredAgent);
  const setPreferredAgent = useMacPilotStore((s) => s.setPreferredAgent);

  const activeGlobalThread = activeGlobalThreadId
    ? globalThreads.find((t) => t.id === activeGlobalThreadId)
    : undefined;

  const sessionTitle = activeAgyConversationId
    ? activeAgyTitle || "Agent Chat"
    : activeGlobalThread
      ? activeGlobalThread.title
      : activeGlobalThreadId
        ? "New Chat"
        : activeProjectId || "Global Session";
  const agentLabel = preferredAgent ?? "Auto";

  return (
    <Screen
      scroll={false}
      contentStyle={styles.screenContent}
      header={
        <View style={[styles.header, { borderBottomColor: palette.border }]}>
          <Pressable
            onPress={() => router.back()}
            hitSlop={10}
            style={({ pressed }) => [styles.backBtn, pressed && styles.pressed]}
          >
            <Ionicons name="chevron-back" size={18} color={palette.fg} />
            <Text style={[styles.backLabel, { color: palette.fg }]}>Sessions</Text>
          </Pressable>

          <Text style={[styles.title, { color: palette.fg }]} numberOfLines={1}>
            {sessionTitle}
          </Text>

          <Pressable
            onPress={() => setAgentSheetOpen(true)}
            hitSlop={8}
            style={({ pressed }) => [
              styles.agentPill,
              { borderColor: palette.border, backgroundColor: palette.surface },
              pressed && styles.pressed,
            ]}
          >
            <Text style={[styles.agentPillText, { color: palette.fg }]}>{agentLabel}</Text>
            <Ionicons name="chevron-down" size={12} color={palette.fgMuted} />
          </Pressable>
        </View>
      }
    >
      <CommandTab
        onOpenDaemon={() => router.push("/settings")}
        onOpenFiles={() => router.push("/modules/mac-pilot/files")}
        onOpenAgentPicker={() => setAgentSheetOpen(true)}
      />

      <Modal
        visible={agentSheetOpen}
        transparent
        animationType="slide"
        onRequestClose={() => setAgentSheetOpen(false)}
      >
        <View style={styles.sheetBackdrop}>
          <Pressable style={styles.sheetScrim} onPress={() => setAgentSheetOpen(false)} />
          <SafeAreaView
            style={[styles.sheet, { backgroundColor: palette.bg, borderColor: palette.border }]}
            edges={["bottom"]}
          >
            <View style={[styles.sheetHeader, { borderBottomColor: palette.border }]}>
              <Text style={[styles.sheetTitle, { color: palette.fg }]}>Select Agent</Text>
              <Pressable onPress={() => setAgentSheetOpen(false)} hitSlop={8}>
                <Ionicons name="close" size={20} color={palette.fg} />
              </Pressable>
            </View>
            <View style={styles.sheetBody}>
              {AGENT_CHOICES.map((opt) => {
                const active = preferredAgent === opt.id;
                return (
                  <Pressable
                    key={opt.label}
                    onPress={() => {
                      setPreferredAgent(opt.id);
                      setAgentSheetOpen(false);
                    }}
                    style={[
                      styles.agentRow,
                      { backgroundColor: palette.surface, borderColor: palette.border },
                      active && { borderColor: palette.fg },
                    ]}
                  >
                    <View style={styles.agentRowCopy}>
                      <Text style={[styles.agentRowTitle, { color: palette.fg }]}>{opt.label}</Text>
                      <Text style={[styles.agentRowDesc, { color: palette.fgMuted }]}>
                        {opt.desc}
                      </Text>
                    </View>
                    {active ? <Ionicons name="checkmark" size={18} color={palette.fg} /> : null}
                  </Pressable>
                );
              })}
            </View>
          </SafeAreaView>
        </View>
      </Modal>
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
    header: {
      height: 50,
      paddingHorizontal: 14,
      flexDirection: "row",
      alignItems: "center",
      justifyContent: "space-between",
      gap: 8,
      borderBottomWidth: StyleSheet.hairlineWidth,
      borderBottomColor: palette.border,
    },
    backBtn: {
      flexDirection: "row",
      alignItems: "center",
      gap: 2,
      minWidth: 78,
    },
    backLabel: {
      fontSize: 14.5,
      fontWeight: "600",
      color: palette.fg,
    },
    title: {
      flex: 1,
      textAlign: "center",
      fontSize: 14.5,
      fontWeight: "700",
      color: palette.fg,
    },
    agentPill: {
      flexDirection: "row",
      alignItems: "center",
      gap: 4,
      paddingHorizontal: 10,
      paddingVertical: 5,
      borderRadius: 999,
      borderWidth: 1,
      borderColor: palette.border,
      backgroundColor: palette.surface,
      minWidth: 68,
      justifyContent: "center",
    },
    agentPillText: {
      fontSize: 12,
      fontWeight: "700",
      color: palette.fg,
    },
    pressed: { opacity: 0.72 },
    sheetBackdrop: {
      flex: 1,
      justifyContent: "flex-end",
      backgroundColor: "rgba(0,0,0,0.42)",
    },
    sheetScrim: { flex: 1 },
    sheet: {
      backgroundColor: palette.bg,
      borderTopLeftRadius: 20,
      borderTopRightRadius: 20,
      borderTopWidth: 1,
      borderColor: palette.border,
    },
    sheetHeader: {
      flexDirection: "row",
      alignItems: "center",
      justifyContent: "space-between",
      paddingHorizontal: 20,
      paddingVertical: 14,
      borderBottomWidth: StyleSheet.hairlineWidth,
      borderBottomColor: palette.border,
    },
    sheetTitle: { fontSize: 16, fontWeight: "700", color: palette.fg },
    sheetBody: { padding: 14, gap: 6 },
    agentRow: {
      flexDirection: "row",
      alignItems: "center",
      justifyContent: "space-between",
      paddingHorizontal: 14,
      paddingVertical: 12,
      borderRadius: 12,
      backgroundColor: palette.surface,
      borderWidth: 1,
      borderColor: palette.border,
    },
    agentRowActive: { borderColor: palette.fg },
    agentRowCopy: { flex: 1, gap: 2 },
    agentRowTitle: { fontSize: 14.5, fontWeight: "700", color: palette.fg },
    agentRowDesc: { fontSize: 12, color: palette.fgMuted },
  });
