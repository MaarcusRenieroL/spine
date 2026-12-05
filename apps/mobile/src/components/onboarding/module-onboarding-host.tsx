import { Ionicons } from "@expo/vector-icons";
import { usePathname } from "expo-router";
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
import { macPilotApi, normalizeDaemonUrl } from "../../lib/mac-pilot/api";
import type { AgentId } from "../../lib/mac-pilot/types";
import { requestNotificationPermissions } from "../../lib/notifications";
import {
  MODULE_ONBOARDING_GUIDES,
  type WizardWidgetKey,
  resolveModuleIdFromPathname,
} from "../../lib/onboarding-catalog";
import { useMacPilotStore } from "../../state/mac-pilot-store";
import { useOnboardingStore } from "../../state/onboarding-store";
import { useVaultKeyStore } from "../../state/vault-key-store";
import { MONO_FONT, useThemePalette, useThemedStyles } from "../../theme/bw";
import type { ThemePalette } from "../../theme/themes";
import { FadeSlideIn, animateLayout } from "../motion";
import { ModalSafeArea } from "../primitives";
import { Badge, Button, Input } from "../ui";
import { OnboardingProgressBar } from "./onboarding-progress-bar";

const AGENT_OPTIONS: readonly { id: AgentId; label: string }[] = [
  { id: "agy", label: "AGY" },
  { id: "opencode", label: "OpenCode" },
  { id: "gemini", label: "Gemini" },
  { id: "ollama", label: "Ollama" },
];

const FOCUS_DURATIONS = [25, 50, 90] as const;

function WizardInlineWidget({ widgetKey }: { widgetKey: WizardWidgetKey }) {
  const styles = useThemedStyles(createStyles);
  const palette = useThemePalette();

  const daemonUrl = useMacPilotStore((s) => s.daemonUrl);
  const preferredAgent = useMacPilotStore((s) => s.preferredAgent);
  const saveDaemonUrl = useMacPilotStore((s) => s.saveDaemonUrl);
  const setPreferredAgent = useMacPilotStore((s) => s.setPreferredAgent);

  const preferredFocusMinutes = useOnboardingStore((s) => s.preferredFocusMinutes);
  const setPreferredFocusMinutes = useOnboardingStore((s) => s.setPreferredFocusMinutes);

  const preventScreenCapture = useVaultKeyStore((s) => s.preventScreenCapture);
  const setVaultPreferences = useVaultKeyStore((s) => s.setVaultPreferences);

  const [urlInput, setUrlInput] = useState(daemonUrl || "");
  const [macStatus, setMacStatus] = useState<string | null>(null);
  const [testingMac, setTestingMac] = useState(false);
  const [notifNote, setNotifNote] = useState<string | null>(null);

  if (widgetKey === "mac_daemon_url") {
    return (
      <View style={styles.widgetBox}>
        <Input
          label="Mac Daemon URL"
          value={urlInput}
          onChangeText={setUrlInput}
          placeholder="http://100.x.y.z:4141"
          autoCapitalize="none"
          autoCorrect={false}
        />
        <Button
          label={testingMac ? "Testing..." : "Save & Test Connection"}
          size="sm"
          variant="outline"
          loading={testingMac}
          onPress={() => {
            void (async () => {
              const normalized = normalizeDaemonUrl(urlInput);
              if (!normalized) {
                setMacStatus("Enter a valid http:// or https:// URL.");
                return;
              }
              setTestingMac(true);
              setMacStatus(null);
              try {
                await saveDaemonUrl(normalized);
                await macPilotApi.getMonitor();
                setMacStatus("Connected to Mac Daemon.");
              } catch {
                setMacStatus("Saved URL, but daemon is unreachable right now.");
              } finally {
                setTestingMac(false);
              }
            })();
          }}
        />
        {macStatus ? <Text style={styles.widgetNote}>{macStatus}</Text> : null}
      </View>
    );
  }

  if (widgetKey === "mac_default_agent") {
    return (
      <View style={styles.widgetBox}>
        <Text style={styles.widgetLabel}>Default Agent</Text>
        <View style={styles.pillRow}>
          {AGENT_OPTIONS.map((agent) => {
            const active = preferredAgent === agent.id;
            return (
              <Pressable
                key={agent.id}
                onPress={() => void setPreferredAgent(agent.id)}
                style={[styles.pill, active && styles.pillActive]}
              >
                <Text style={[styles.pillText, active && styles.pillTextActive]}>
                  {agent.label}
                </Text>
              </Pressable>
            );
          })}
        </View>
      </View>
    );
  }

  if (widgetKey === "focus_duration") {
    return (
      <View style={styles.widgetBox}>
        <Text style={styles.widgetLabel}>Default Focus Session</Text>
        <View style={styles.pillRow}>
          {FOCUS_DURATIONS.map((mins) => {
            const active = preferredFocusMinutes === mins;
            return (
              <Pressable
                key={mins}
                onPress={() => void setPreferredFocusMinutes(mins)}
                style={[styles.pill, active && styles.pillActive]}
              >
                <Text style={[styles.pillText, active && styles.pillTextActive]}>{mins} min</Text>
              </Pressable>
            );
          })}
        </View>
      </View>
    );
  }

  if (widgetKey === "automations_notifications") {
    return (
      <View style={styles.widgetBox}>
        <Button
          label="Enable Notifications"
          size="sm"
          variant="outline"
          onPress={() => {
            void requestNotificationPermissions().then((granted) => {
              setNotifNote(
                granted
                  ? "Notifications enabled."
                  : "Permission denied — you can enable it in OS Settings.",
              );
            });
          }}
        />
        {notifNote ? <Text style={styles.widgetNote}>{notifNote}</Text> : null}
      </View>
    );
  }

  return (
    <View style={styles.widgetBox}>
      <View style={styles.switchRow}>
        <Text style={styles.widgetLabel}>Block Screenshots in Vault</Text>
        <Switch
          value={preventScreenCapture}
          onValueChange={(val) => void setVaultPreferences({ preventScreenCapture: val })}
          trackColor={{ false: palette.border, true: palette.accent }}
          thumbColor={palette.bg}
        />
      </View>
    </View>
  );
}

export function ModuleOnboardingHost() {
  const styles = useThemedStyles(createStyles);
  const palette = useThemePalette();
  const pathname = usePathname();

  const hydrated = useOnboardingStore((s) => s.hydrated);
  const completedModules = useOnboardingStore((s) => s.completedModules);
  const activeGuideModuleId = useOnboardingStore((s) => s.activeGuideModuleId);
  const markModuleCompleted = useOnboardingStore((s) => s.markModuleCompleted);
  const closeModuleGuide = useOnboardingStore((s) => s.closeModuleGuide);

  const routeModuleId = resolveModuleIdFromPathname(pathname);
  const targetModuleId =
    activeGuideModuleId ??
    (hydrated && routeModuleId && !completedModules.includes(routeModuleId) ? routeModuleId : null);

  const guide = targetModuleId ? MODULE_ONBOARDING_GUIDES[targetModuleId] : undefined;
  const [stepState, setStepState] = useState<{ moduleId: string | null; index: number }>({
    moduleId: null,
    index: 0,
  });

  if (!guide) return null;

  const stepIndex = stepState.moduleId === guide.moduleId ? stepState.index : 0;
  const setStepIndex = (updater: (current: number) => number) => {
    setStepState({
      moduleId: guide.moduleId,
      index: updater(stepIndex),
    });
  };

  const step = guide.steps[stepIndex] ?? guide.steps[0];
  const totalSteps = guide.steps.length;
  const isLast = stepIndex >= totalSteps - 1;

  function finishGuide() {
    if (!guide) return;
    if (completedModules.includes(guide.moduleId)) {
      closeModuleGuide();
    } else {
      void markModuleCompleted(guide.moduleId);
    }
  }

  return (
    <Modal visible animationType="slide" presentationStyle="pageSheet" onRequestClose={finishGuide}>
      <ModalSafeArea>
        <KeyboardAvoidingView
          style={styles.flex}
          behavior={Platform.OS === "ios" ? "padding" : undefined}
        >
          <View style={styles.sheet}>
            <View style={styles.topHeader}>
              <View style={styles.moduleTagRow}>
                <Badge label={guide.badgeLabel} />
                <Text style={styles.moduleName}>{guide.moduleName}</Text>
              </View>
              <Pressable onPress={finishGuide} hitSlop={10}>
                <Text style={styles.skipText}>Skip</Text>
              </Pressable>
            </View>

            <OnboardingProgressBar step={stepIndex + 1} totalSteps={totalSteps} />

            <ScrollView
              contentContainerStyle={styles.scrollBody}
              showsVerticalScrollIndicator={false}
            >
              <FadeSlideIn key={step.id} offsetY={8}>
                <View style={styles.iconCircle}>
                  <Ionicons
                    name={step.icon as keyof typeof Ionicons.glyphMap}
                    size={28}
                    color={palette.fg}
                  />
                </View>

                <Text style={styles.stepTitle}>{step.title}</Text>
                <Text style={styles.stepDescription}>{step.description}</Text>

                {step.widgetKey ? <WizardInlineWidget widgetKey={step.widgetKey} /> : null}

                <View style={styles.tipCard}>
                  <Ionicons name="bulb-outline" size={16} color={palette.fgMuted} />
                  <Text style={styles.tipText}>{step.tip}</Text>
                </View>
              </FadeSlideIn>
            </ScrollView>

            <View style={styles.footer}>
              {stepIndex > 0 ? (
                <View style={styles.footerBtn}>
                  <Button
                    label="Back"
                    variant="secondary"
                    onPress={() => {
                      animateLayout();
                      setStepIndex((i) => Math.max(0, i - 1));
                    }}
                  />
                </View>
              ) : null}
              <View style={styles.footerBtnPrimary}>
                <Button
                  label={isLast ? "Done" : "Next"}
                  onPress={() => {
                    if (isLast) {
                      finishGuide();
                    } else {
                      animateLayout();
                      setStepIndex((i) => Math.min(totalSteps - 1, i + 1));
                    }
                  }}
                />
              </View>
            </View>
          </View>
        </KeyboardAvoidingView>
      </ModalSafeArea>
    </Modal>
  );
}

const createStyles = (palette: ThemePalette) =>
  StyleSheet.create({
    flex: { flex: 1 },
    sheet: {
      flex: 1,
      backgroundColor: palette.bg,
      paddingHorizontal: 20,
      paddingTop: 12,
      paddingBottom: 16,
    },
    topHeader: {
      flexDirection: "row",
      alignItems: "center",
      justifyContent: "space-between",
      marginBottom: 14,
    },
    moduleTagRow: {
      flexDirection: "row",
      alignItems: "center",
      gap: 10,
    },
    moduleName: {
      color: palette.fg,
      fontSize: 15,
      fontWeight: "600",
    },
    skipText: {
      color: palette.fgMuted,
      fontSize: 14,
      fontWeight: "500",
    },
    scrollBody: {
      paddingTop: 12,
      paddingBottom: 24,
    },
    iconCircle: {
      width: 56,
      height: 56,
      borderRadius: 16,
      backgroundColor: palette.surface,
      borderWidth: 1,
      borderColor: palette.border,
      alignItems: "center",
      justifyContent: "center",
      marginBottom: 18,
    },
    stepTitle: {
      color: palette.fg,
      fontSize: 22,
      fontWeight: "700",
      letterSpacing: -0.3,
      marginBottom: 10,
    },
    stepDescription: {
      color: palette.fgMuted,
      fontSize: 15,
      lineHeight: 22,
      marginBottom: 16,
    },
    tipCard: {
      flexDirection: "row",
      alignItems: "flex-start",
      gap: 8,
      backgroundColor: palette.surface,
      borderWidth: 1,
      borderColor: palette.border,
      borderRadius: 12,
      padding: 12,
      marginTop: 8,
    },
    tipText: {
      flex: 1,
      color: palette.fgMuted,
      fontSize: 13,
      lineHeight: 18,
    },
    widgetBox: {
      backgroundColor: palette.surface,
      borderWidth: 1,
      borderColor: palette.border,
      borderRadius: 12,
      padding: 14,
      gap: 10,
      marginBottom: 12,
    },
    widgetLabel: {
      color: palette.fg,
      fontSize: 13,
      fontWeight: "600",
    },
    widgetNote: {
      color: palette.fgMuted,
      fontFamily: MONO_FONT,
      fontSize: 12,
    },
    pillRow: {
      flexDirection: "row",
      flexWrap: "wrap",
      gap: 8,
    },
    pill: {
      borderWidth: 1,
      borderColor: palette.border,
      borderRadius: 999,
      paddingHorizontal: 12,
      paddingVertical: 6,
      backgroundColor: palette.bg,
    },
    pillActive: {
      backgroundColor: palette.invertedBg,
      borderColor: palette.invertedBg,
    },
    pillText: {
      color: palette.fg,
      fontSize: 12,
      fontWeight: "600",
    },
    pillTextActive: {
      color: palette.invertedFg,
    },
    switchRow: {
      flexDirection: "row",
      alignItems: "center",
      justifyContent: "space-between",
    },
    footer: {
      flexDirection: "row",
      gap: 10,
      paddingTop: 12,
      borderTopWidth: StyleSheet.hairlineWidth,
      borderTopColor: palette.border,
    },
    footerBtn: {
      flex: 1,
    },
    footerBtnPrimary: {
      flex: 2,
    },
  });
