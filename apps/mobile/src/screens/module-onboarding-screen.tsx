import { useRouter } from "expo-router";
import { Pressable, Text as RNText, StyleSheet, View } from "react-native";
import { SpringScale, animateLayout } from "../components/motion";
import { NavHeader, Screen, SectionLabel } from "../components/primitives";
import { Badge, Button, Text } from "../components/ui";
import { useAuthStore } from "../state/auth-store";
import { BW } from "../theme/bw";

interface ModuleGroup {
  group: string;
  items: { id: string; name: string; desc: string }[];
}

const MODULE_GROUPS: ModuleGroup[] = [
  {
    group: "Daily Core",
    items: [
      { id: "today", name: "Today & Inbox", desc: "Daily command center & quick capture" },
      {
        id: "automations",
        name: "Automations & Alerts",
        desc: "Offline rules & blocking action gates",
      },
    ],
  },
  {
    group: "Productivity",
    items: [
      { id: "tasks", name: "Tasks & Projects", desc: "Checklists, Kanban, and dependencies" },
      { id: "calendar", name: "Calendar", desc: "Standalone time-blocking & events" },
      {
        id: "goals",
        name: "Goals & Milestones",
        desc: "Quarterly targets & cross-module progress",
      },
    ],
  },
  {
    group: "Discipline",
    items: [
      { id: "habits", name: "Habits & Reset Arcs", desc: "Daily quests, streaks & heatmaps" },
      { id: "focus", name: "Focus & App Blocker", desc: "Deep-work timer, allowlist & limits" },
    ],
  },
  {
    group: "Knowledge & Life",
    items: [
      {
        id: "knowledge",
        name: "Knowledge Base & Journal",
        desc: "Notes, wiki-links, bookmarks & daily log",
      },
      { id: "health", name: "Health & Fitness", desc: "Workouts, nutrition, hydration & sleep" },
      { id: "finance", name: "Finance (INR)", desc: "Double-entry ledger, budgets, cards & EMIs" },
    ],
  },
  {
    group: "Security & Career",
    items: [
      { id: "vault", name: "Vault", desc: "Passwords, TOTP, passkeys & documents" },
      { id: "jobs", name: "Job Tracker", desc: "Application pipeline & interview notes" },
      { id: "email", name: "Email Follow-Ups", desc: "Reply tracking & outreach reminders" },
      { id: "contacts", name: "Personal CRM", desc: "People directory & interaction logs" },
      { id: "reviews", name: "Reviews & Analytics", desc: "Weekly, monthly & yearly scorecards" },
    ],
  },
];

const ALL_MODULE_IDS = MODULE_GROUPS.flatMap((g) => g.items.map((i) => i.id));
const STARTER_IDS = ["today", "tasks", "calendar", "habits", "knowledge", "finance"];
const MINIMAL_IDS = ["today", "tasks", "knowledge"];

export function ModuleOnboardingScreen() {
  const {
    enabledModules,
    loading,
    returnRouteAfterModules,
    toggleModule,
    setEnabledModules,
    completeModuleOnboarding,
  } = useAuthStore();
  const router = useRouter();

  return (
    <Screen
      header={
        <NavHeader
          title="Personalize Spine"
          onBack={returnRouteAfterModules === "settings" ? () => router.back() : undefined}
          right={<Badge label={`${enabledModules.length} selected`} />}
        />
      }
      footer={
        <Button
          label={
            loading
              ? "Saving..."
              : returnRouteAfterModules === "settings"
                ? "Save Modules"
                : "Continue to Spine"
          }
          loading={loading}
          disabled={enabledModules.length === 0}
          onPress={() =>
            void completeModuleOnboarding().then(() =>
              router.replace(returnRouteAfterModules === "settings" ? "/settings" : "/"),
            )
          }
        />
      }
    >
      <View style={styles.intro}>
        <Text variant="title">Choose your modules</Text>
        <Text variant="muted">
          Enable only what you want on your home screen. You can add or hide modules anytime.
        </Text>
      </View>

      <View style={styles.presets}>
        <Button
          label="Starter"
          variant="outline"
          size="sm"
          onPress={() => {
            animateLayout();
            setEnabledModules(STARTER_IDS);
          }}
        />
        <Button
          label="All Modules"
          variant="outline"
          size="sm"
          onPress={() => {
            animateLayout();
            setEnabledModules(ALL_MODULE_IDS);
          }}
        />
        <Button
          label="Minimal"
          variant="outline"
          size="sm"
          onPress={() => {
            animateLayout();
            setEnabledModules(MINIMAL_IDS);
          }}
        />
      </View>

      {MODULE_GROUPS.map((group) => (
        <View key={group.group} style={styles.groupWrap}>
          <SectionLabel label={group.group} />
          <View style={styles.listGroup}>
            {group.items.map((item, idx) => {
              const selected = enabledModules.includes(item.id);
              const isLast = idx === group.items.length - 1;
              return (
                <Pressable
                  key={item.id}
                  onPress={() => toggleModule(item.id)}
                  style={({ pressed }) => [
                    styles.row,
                    !isLast && styles.rowBorder,
                    pressed && styles.rowPressed,
                  ]}
                >
                  <View style={styles.flex}>
                    <RNText style={styles.name}>{item.name}</RNText>
                    <RNText style={styles.desc}>{item.desc}</RNText>
                  </View>
                  <View style={[styles.checkCircle, selected && styles.checkCircleActive]}>
                    {selected ? (
                      <SpringScale initialScale={0.5}>
                        <RNText style={styles.checkMark}>✓</RNText>
                      </SpringScale>
                    ) : null}
                  </View>
                </Pressable>
              );
            })}
          </View>
        </View>
      ))}
    </Screen>
  );
}

const styles = StyleSheet.create({
  flex: { flex: 1 },
  intro: { gap: 4 },
  presets: { flexDirection: "row", gap: 8, flexWrap: "wrap" },
  groupWrap: { gap: 12 },
  listGroup: {
    backgroundColor: BW.surface,
    borderWidth: 1,
    borderColor: BW.border,
    borderRadius: 14,
    overflow: "hidden",
  },
  row: {
    flexDirection: "row",
    alignItems: "center",
    gap: 12,
    paddingHorizontal: 16,
    paddingVertical: 13,
  },
  rowBorder: { borderBottomWidth: 1, borderBottomColor: BW.border },
  rowPressed: { backgroundColor: BW.surfaceAlt },
  name: { color: BW.fg, fontSize: 15, fontWeight: "600" },
  desc: { color: BW.fgMuted, fontSize: 12.5, marginTop: 2 },
  checkCircle: {
    width: 22,
    height: 22,
    borderRadius: 999,
    borderWidth: 1.5,
    borderColor: BW.borderStrong,
    alignItems: "center",
    justifyContent: "center",
    backgroundColor: BW.surface,
  },
  checkCircleActive: {
    backgroundColor: BW.fg,
    borderColor: BW.fg,
  },
  checkMark: { color: BW.invertedFg, fontSize: 12, fontWeight: "800" },
});
