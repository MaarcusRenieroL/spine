import { Ionicons } from "@expo/vector-icons";
import { SAFETY_WHITELIST_APPS, getBlockerRulePayload, getFocusSessionPayload } from "@spine/core";
import type { FocusMode } from "@spine/types";
import { useRouter } from "expo-router";
import { useEffect, useState } from "react";
import { Pressable, Text as RNText, StyleSheet, Switch, View } from "react-native";
import { ProgressRing } from "../../components/habits/progress-ring";
import {
  ListGroup,
  ListRow,
  NavHeader,
  Screen,
  SectionLabel,
  SegmentedControl,
} from "../../components/primitives";
import { Badge, Button, Card, Input, Text } from "../../components/ui";
import { useFocusStore } from "../../state/focus-store";
import { BW, MONO_FONT } from "../../theme/bw";

type FocusTab = "timer" | "blocker" | "history";

const PRESETS: ReadonlyArray<{ id: string; label: string; mode: FocusMode; sec: number }> = [
  { id: "pomo25", label: "Pomodoro 25m", mode: "POMODORO", sec: 1500 },
  { id: "deep50", label: "Deep 50m", mode: "CUSTOM", sec: 3000 },
  { id: "sprint15", label: "Sprint 15m", mode: "CUSTOM", sec: 900 },
  { id: "stopwatch", label: "Stopwatch", mode: "STOPWATCH", sec: 0 },
];

function formatMmSs(totalSec: number): string {
  const safe = Math.max(0, Math.floor(totalSec));
  const mins = Math.floor(safe / 60);
  const secs = safe % 60;
  return `${String(mins).padStart(2, "0")}:${String(secs).padStart(2, "0")}`;
}

export function FocusScreen() {
  const router = useRouter();
  const {
    error,
    activeSession,
    elapsedSec,
    sessions,
    stats,
    blocker,
    loadFocus,
    tick,
    startSession,
    pauseSession,
    resumeSession,
    completeSession,
    cancelSession,
    toggleRule,
    spendGrace,
    resetGrace,
    incrementReelsBlocked,
    enableAntiTamper,
    addKeyword,
    removeKeyword,
  } = useFocusStore();

  const [tab, setTab] = useState<FocusTab>("timer");
  const [presetId, setPresetId] = useState("pomo25");
  const [sessionLabel, setSessionLabel] = useState("Deep Work");
  const [strictLock, setStrictLock] = useState(true);
  const [newKeyword, setNewKeyword] = useState("");

  useEffect(() => {
    void loadFocus();
  }, [loadFocus]);

  useEffect(() => {
    const interval = setInterval(() => {
      tick();
    }, 1000);
    return () => clearInterval(interval);
  }, [tick]);

  const activePayload = activeSession ? getFocusSessionPayload(activeSession) : null;
  const selectedPreset = PRESETS.find((p) => p.id === presetId) ?? PRESETS[0]!;

  const displaySeconds = activePayload
    ? activePayload.mode === "STOPWATCH"
      ? elapsedSec
      : Math.max(0, activePayload.planned_duration_sec - elapsedSec)
    : selectedPreset.sec;

  const timerProgressPct = activePayload
    ? activePayload.mode === "STOPWATCH"
      ? Math.min(100, Math.round((elapsedSec / 3600) * 100))
      : activePayload.planned_duration_sec > 0
        ? Math.min(100, Math.round((elapsedSec / activePayload.planned_duration_sec) * 100))
        : 0
    : 0;

  const allowRule = blocker?.allowlistRule ? getBlockerRulePayload(blocker.allowlistRule) : null;
  const reelsRule = blocker?.reelsRule ? getBlockerRulePayload(blocker.reelsRule) : null;
  const nsfwRule = blocker?.nsfwRule ? getBlockerRulePayload(blocker.nsfwRule) : null;

  const gracePct =
    blocker && blocker.weeklyGraceMins > 0
      ? Math.min(100, Math.round((blocker.remainingGraceMins / blocker.weeklyGraceMins) * 100))
      : 0;

  return (
    <Screen contentStyle={{ paddingBottom: 108 }} header={<NavHeader title="Focus & Wellbeing" />}>
      <SegmentedControl
        value={tab}
        onChange={(v) => setTab(v as FocusTab)}
        options={[
          { value: "timer", label: "Timer" },
          { value: "blocker", label: "Blocker" },
          { value: "history", label: "History" },
        ]}
      />

      {error ? (
        <Card style={styles.errorCard}>
          <RNText style={{ color: BW.danger, fontSize: 13, fontWeight: "600" }}>{error}</RNText>
        </Card>
      ) : null}

      {tab === "timer" ? (
        <View style={styles.stack}>
          {/* Timer Hero */}
          <View style={styles.heroCard}>
            <View style={styles.heroTop}>
              <View style={{ flex: 1, gap: 4 }}>
                <RNText style={styles.heroKicker}>
                  {activePayload
                    ? `${activePayload.mode} · ${activePayload.status}`
                    : selectedPreset.label.toUpperCase()}
                </RNText>
                <RNText style={styles.heroClock}>{formatMmSs(displaySeconds)}</RNText>
                <RNText style={styles.heroSub} numberOfLines={1}>
                  {activePayload ? activePayload.label : sessionLabel || "Deep Work"}
                </RNText>
              </View>
              <ProgressRing
                size={76}
                strokeWidth={6}
                progressPct={timerProgressPct}
                label={`${timerProgressPct}%`}
                sublabel={activePayload?.strict_lock ? "Strict" : "Focus"}
              />
            </View>

            {activePayload ? (
              <View style={styles.heroBtns}>
                {activePayload.status === "RUNNING" ? (
                  <Pressable onPress={() => void pauseSession()} style={styles.heroBtnSecondary}>
                    <RNText style={styles.heroBtnSecondaryText}>Pause</RNText>
                  </Pressable>
                ) : (
                  <Pressable onPress={() => void resumeSession()} style={styles.heroBtnPrimary}>
                    <RNText style={styles.heroBtnPrimaryText}>Resume</RNText>
                  </Pressable>
                )}
                <Pressable onPress={() => void completeSession()} style={styles.heroBtnPrimary}>
                  <RNText style={styles.heroBtnPrimaryText}>Complete</RNText>
                </Pressable>
                <Pressable onPress={() => void cancelSession()} style={styles.heroBtnSecondary}>
                  <RNText style={styles.heroBtnSecondaryText}>Cancel</RNText>
                </Pressable>
              </View>
            ) : (
              <Pressable
                onPress={() =>
                  void startSession({
                    mode: selectedPreset.mode,
                    label: sessionLabel.trim() || selectedPreset.label,
                    planned_duration_sec: selectedPreset.sec,
                    strict_lock: strictLock,
                  })
                }
                style={styles.heroBtnPrimary}
              >
                <RNText style={styles.heroBtnPrimaryText}>Start Focus Session</RNText>
              </Pressable>
            )}
          </View>

          {!activePayload ? (
            <Card style={styles.configCard}>
              <View style={styles.presetRow}>
                {PRESETS.map((p) => {
                  const active = p.id === presetId;
                  return (
                    <Pressable
                      key={p.id}
                      onPress={() => setPresetId(p.id)}
                      style={[styles.presetPill, active && styles.presetPillActive]}
                    >
                      <RNText style={[styles.presetText, active && styles.presetTextActive]}>
                        {p.label}
                      </RNText>
                    </Pressable>
                  );
                })}
              </View>

              <Input
                label="Session Focus"
                value={sessionLabel}
                onChangeText={setSessionLabel}
                placeholder="What are you working on?"
              />

              <View style={styles.switchRow}>
                <View style={{ flex: 1, gap: 2 }}>
                  <RNText style={styles.rowTitle}>Strict Focus Lock</RNText>
                  <Text variant="muted">Freeze Weekly Grace Allowance during session</Text>
                </View>
                <Switch value={strictLock} onValueChange={setStrictLock} />
              </View>
            </Card>
          ) : null}

          <View style={styles.summaryRow}>
            <Card style={styles.summaryBox}>
              <RNText style={styles.summaryNum}>{stats.todayFocusMins}m</RNText>
              <RNText style={styles.summaryLbl}>Today</RNText>
            </Card>
            <Card style={styles.summaryBox}>
              <RNText style={styles.summaryNum}>{stats.weekFocusMins}m</RNText>
              <RNText style={styles.summaryLbl}>7 Days</RNText>
            </Card>
            <Card style={styles.summaryBox}>
              <RNText style={styles.summaryNum}>{stats.completedSessionsCount}</RNText>
              <RNText style={styles.summaryLbl}>Sessions</RNText>
            </Card>
          </View>
        </View>
      ) : null}

      {tab === "blocker" ? (
        <View style={styles.stack}>
          {/* Safety Whitelist */}
          <Card style={styles.whitelistCard}>
            <View style={styles.cardHeader}>
              <Ionicons name="shield-checkmark-outline" size={18} color={BW.fg} />
              <RNText style={styles.rowTitle}>Untouchable Safety Whitelist</RNText>
            </View>
            <Text variant="muted">{SAFETY_WHITELIST_APPS.join(" · ")}</Text>
          </Card>

          {/* Allowlist & Weekly Grace Allowance */}
          {blocker?.allowlistRule && allowRule ? (
            <Card style={styles.blockerCard}>
              <View style={styles.switchRow}>
                <View style={{ flex: 1, gap: 2 }}>
                  <RNText style={styles.rowTitle}>{allowRule.name}</RNText>
                  <Text variant="muted">
                    {blocker.remainingGraceMins}m of {blocker.weeklyGraceMins}m grace remaining
                  </Text>
                </View>
                <Switch
                  value={allowRule.is_enabled}
                  onValueChange={(v) => void toggleRule(blocker.allowlistRule!.id, v)}
                />
              </View>

              <View style={styles.progressTrack}>
                <View style={[styles.progressFill, { width: `${gracePct}%` }]} />
              </View>

              <View style={styles.chipWrap}>
                {allowRule.allowed_apps.map((app) => (
                  <Badge key={app} label={app} />
                ))}
              </View>

              <View style={styles.btnRow}>
                <Button
                  label="Use 15m Grace"
                  variant="outline"
                  size="sm"
                  onPress={() => void spendGrace(15)}
                />
                <Button
                  label="Reset Bank"
                  variant="outline"
                  size="sm"
                  onPress={() => void resetGrace()}
                />
              </View>
            </Card>
          ) : null}

          {/* Reels & Shorts Counter / Blocker */}
          {blocker?.reelsRule && reelsRule ? (
            <Card style={styles.blockerCard}>
              <View style={styles.switchRow}>
                <View style={{ flex: 1, gap: 2 }}>
                  <RNText style={styles.rowTitle}>{reelsRule.name}</RNText>
                  <Text variant="muted">
                    {blocker.reelsBlockedToday} Reels/Shorts feeds blocked today
                  </Text>
                </View>
                <Switch
                  value={reelsRule.is_enabled}
                  onValueChange={(v) => void toggleRule(blocker.reelsRule!.id, v)}
                />
              </View>
              <Button
                label="+1 Simulate Blocked Feed"
                variant="outline"
                size="sm"
                onPress={() => void incrementReelsBlocked()}
              />
            </Card>
          ) : null}

          {/* NSFW DNS & Keyword Blocker + Anti-Tamper */}
          {blocker?.nsfwRule && nsfwRule ? (
            <Card style={styles.blockerCard}>
              <View style={styles.switchRow}>
                <View style={{ flex: 1, gap: 2 }}>
                  <RNText style={styles.rowTitle}>{nsfwRule.name}</RNText>
                  <Text variant="muted">
                    {blocker.isAntiTamperActive
                      ? "Anti-Tamper Lock active (24h cooldown)"
                      : "DNS & real-time keyword/input filter"}
                  </Text>
                </View>
                <Switch
                  value={nsfwRule.is_enabled}
                  onValueChange={(v) => void toggleRule(blocker.nsfwRule!.id, v)}
                />
              </View>

              <View style={styles.chipWrap}>
                {nsfwRule.nsfw_keywords.map((kw) => (
                  <Pressable key={kw} onPress={() => void removeKeyword(kw)} style={styles.kwChip}>
                    <RNText style={styles.kwChipText}>{kw} ×</RNText>
                  </Pressable>
                ))}
              </View>

              <View style={styles.kwInputRow}>
                <View style={{ flex: 1 }}>
                  <Input
                    value={newKeyword}
                    onChangeText={setNewKeyword}
                    placeholder="Add blocked keyword..."
                    autoCapitalize="none"
                  />
                </View>
                <Button
                  label="Add"
                  size="sm"
                  onPress={() => {
                    if (!newKeyword.trim()) return;
                    void addKeyword(newKeyword.trim()).then(() => setNewKeyword(""));
                  }}
                />
              </View>

              {!blocker.isAntiTamperActive ? (
                <Button
                  label="Enable 24h Anti-Tamper Lock"
                  variant="outline"
                  onPress={() => void enableAntiTamper(24)}
                />
              ) : (
                <Badge label="ANTI-TAMPER LOCKED" inverted />
              )}
            </Card>
          ) : null}

          {blocker && blocker.appLimits.length > 0 ? (
            <>
              <SectionLabel label="App Daily Limits" />
              <ListGroup>
                {blocker.appLimits.map((rule, idx) => {
                  const p = getBlockerRulePayload(rule);
                  return (
                    <ListRow
                      key={rule.id}
                      label={p.name}
                      subtitle={p.package_or_domain ?? undefined}
                      value={`${p.daily_cap_mins ?? 0}m/day`}
                      isLast={idx === blocker.appLimits.length - 1}
                    />
                  );
                })}
              </ListGroup>
            </>
          ) : null}

          <Card>
            <Text variant="muted">
              Note: OS-level Android Accessibility/VPN & iOS Screen Time shield enforcement ships in
              SPINE-1.3.x.
            </Text>
          </Card>
        </View>
      ) : null}

      {tab === "history" ? (
        <View style={styles.stack}>
          <View style={styles.summaryRow}>
            <Card style={styles.summaryBox}>
              <RNText style={styles.summaryNum}>{stats.totalFocusMins}m</RNText>
              <RNText style={styles.summaryLbl}>All-Time</RNText>
            </Card>
            <Card style={styles.summaryBox}>
              <RNText style={styles.summaryNum}>{stats.completedSessionsCount}</RNText>
              <RNText style={styles.summaryLbl}>Completed</RNText>
            </Card>
          </View>

          <SectionLabel label="Recent Sessions" />
          {sessions.length === 0 ? (
            <Card>
              <Text variant="muted">No focus sessions recorded yet.</Text>
            </Card>
          ) : (
            <ListGroup>
              {sessions.map((s, idx) => {
                const p = getFocusSessionPayload(s);
                const mins = Math.max(1, Math.round(p.actual_duration_sec / 60));
                return (
                  <ListRow
                    key={s.id}
                    label={p.label}
                    subtitle={`${p.mode} · ${p.status}${p.notes ? ` · ${p.notes}` : ""}`}
                    value={`${mins}m`}
                    isLast={idx === sessions.length - 1}
                  />
                );
              })}
            </ListGroup>
          )}
        </View>
      ) : null}
    </Screen>
  );
}

const styles = StyleSheet.create({
  stack: { gap: 14, paddingBottom: 24 },
  errorCard: { borderColor: BW.danger, backgroundColor: BW.dangerSurface },
  heroCard: {
    backgroundColor: BW.invertedBg,
    borderRadius: 16,
    padding: 16,
    gap: 14,
  },
  heroTop: { flexDirection: "row", alignItems: "center", justifyContent: "space-between", gap: 12 },
  heroKicker: {
    fontFamily: MONO_FONT,
    fontSize: 10,
    fontWeight: "700",
    color: "rgba(255,255,255,0.68)",
    letterSpacing: 0.6,
  },
  heroClock: {
    fontFamily: MONO_FONT,
    fontSize: 36,
    fontWeight: "800",
    color: BW.invertedFg,
  },
  heroSub: { color: "rgba(255,255,255,0.75)", fontSize: 13, fontWeight: "500" },
  heroBtns: { flexDirection: "row", gap: 8 },
  heroBtnPrimary: {
    flex: 1,
    backgroundColor: BW.invertedFg,
    borderRadius: 10,
    paddingVertical: 11,
    alignItems: "center",
  },
  heroBtnPrimaryText: { color: BW.invertedBg, fontSize: 13, fontWeight: "700" },
  heroBtnSecondary: {
    paddingHorizontal: 14,
    paddingVertical: 11,
    borderRadius: 10,
    borderWidth: 1,
    borderColor: "rgba(255,255,255,0.3)",
    alignItems: "center",
  },
  heroBtnSecondaryText: { color: BW.invertedFg, fontSize: 13, fontWeight: "600" },
  configCard: { gap: 12 },
  presetRow: { flexDirection: "row", flexWrap: "wrap", gap: 8 },
  presetPill: {
    paddingHorizontal: 10,
    paddingVertical: 6,
    borderRadius: 999,
    borderWidth: 1,
    borderColor: BW.border,
    backgroundColor: BW.surface,
  },
  presetPillActive: { backgroundColor: BW.invertedBg, borderColor: BW.invertedBg },
  presetText: { fontSize: 12, fontWeight: "600", color: BW.fgMuted },
  presetTextActive: { color: BW.invertedFg },
  switchRow: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    gap: 12,
  },
  rowTitle: { fontSize: 15, fontWeight: "600", color: BW.fg },
  summaryRow: { flexDirection: "row", gap: 10 },
  summaryBox: { flex: 1, alignItems: "center", paddingVertical: 12, gap: 3 },
  summaryNum: { fontFamily: MONO_FONT, fontSize: 18, fontWeight: "800", color: BW.fg },
  summaryLbl: { fontSize: 11, color: BW.fgMuted, fontWeight: "600" },
  whitelistCard: { gap: 6 },
  cardHeader: { flexDirection: "row", alignItems: "center", gap: 8 },
  blockerCard: { gap: 12 },
  progressTrack: {
    height: 6,
    borderRadius: 3,
    backgroundColor: BW.surfaceAlt,
    overflow: "hidden",
  },
  progressFill: { height: "100%", backgroundColor: BW.fg, borderRadius: 3 },
  chipWrap: { flexDirection: "row", flexWrap: "wrap", gap: 6 },
  btnRow: { flexDirection: "row", gap: 8 },
  kwChip: {
    paddingHorizontal: 10,
    paddingVertical: 4,
    borderRadius: 999,
    backgroundColor: BW.surfaceAlt,
    borderWidth: 1,
    borderColor: BW.border,
  },
  kwChipText: { fontFamily: MONO_FONT, fontSize: 11, fontWeight: "600", color: BW.fg },
  kwInputRow: { flexDirection: "row", alignItems: "center", gap: 8 },
});
