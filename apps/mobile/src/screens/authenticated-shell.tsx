import { Ionicons } from "@expo/vector-icons";
import { useRouter } from "expo-router";
import { useEffect, useState } from "react";
import { Pressable, Text as RNText, StyleSheet, View } from "react-native";
import { ModuleSwitcherModal } from "../components/module-switcher";
import { FadeSlideIn } from "../components/motion";
import { ListGroup, ListRow, Screen, SectionLabel } from "../components/primitives";
import { Button, Card, Text } from "../components/ui";
import { MODULE_CATALOG, type ModuleCatalogEntry } from "../lib/modules";
import { useAuthStore } from "../state/auth-store";
import { useInboxStore } from "../state/inbox-store";
import { BW } from "../theme/bw";
import { InboxView } from "./inbox-screen";
import { TodayView } from "./today-screen";

type ShellTab = "today" | "inbox" | "modules";

export function AuthenticatedShell() {
  const { enabledModules, setReturnRouteAfterModules } = useAuthStore();
  const router = useRouter();
  const pendingCount = useInboxStore((s) => s.counts.pending);
  const loadInbox = useInboxStore((s) => s.loadInbox);

  const [activeTab, setActiveTab] = useState<ShellTab>("today");
  const [switcherOpen, setSwitcherOpen] = useState(false);

  useEffect(() => {
    void loadInbox();
  }, [loadInbox]);

  const tabTitle =
    activeTab === "today" ? "Today" : activeTab === "inbox" ? "Universal Inbox" : "Modules";

  const selectedEntries = enabledModules
    .map((id) => MODULE_CATALOG[id])
    .filter((entry): entry is ModuleCatalogEntry => Boolean(entry));

  const enabledReady = selectedEntries.filter((m) => m.implemented);
  const upcomingModules = selectedEntries.filter((m) => !m.implemented);

  return (
    <Screen
      footer={
        <View style={styles.tabBar}>
          <Pressable
            onPress={() => setActiveTab("today")}
            style={[styles.tabItem, activeTab === "today" && styles.tabItemActive]}
          >
            <RNText style={[styles.tabLabel, activeTab === "today" && styles.tabLabelActive]}>
              Today
            </RNText>
          </Pressable>
          <Pressable
            onPress={() => setActiveTab("inbox")}
            style={[styles.tabItem, activeTab === "inbox" && styles.tabItemActive]}
          >
            <RNText style={[styles.tabLabel, activeTab === "inbox" && styles.tabLabelActive]}>
              Inbox{pendingCount > 0 ? ` (${pendingCount})` : ""}
            </RNText>
          </Pressable>
          <Pressable onPress={() => router.push("/vault")} style={styles.tabItem}>
            <RNText style={styles.tabLabel}>Vault</RNText>
          </Pressable>
          <Pressable
            onPress={() => setActiveTab("modules")}
            style={[styles.tabItem, activeTab === "modules" && styles.tabItemActive]}
          >
            <RNText style={[styles.tabLabel, activeTab === "modules" && styles.tabLabelActive]}>
              Modules
            </RNText>
          </Pressable>
        </View>
      }
    >
      <View style={styles.topBar}>
        <Pressable
          onPress={() => setSwitcherOpen(true)}
          hitSlop={8}
          accessibilityLabel="Open module switcher"
          style={({ pressed }) => [styles.brandRow, pressed && styles.pressed]}
        >
          <View style={styles.logoSmall}>
            <RNText style={styles.logoText}>S</RNText>
          </View>
          <Text variant="subtitle">{tabTitle}</Text>
          <Ionicons name="chevron-down" size={16} color={BW.fgMuted} />
        </Pressable>
        <Pressable
          onPress={() => router.push("/settings")}
          accessibilityLabel="Settings"
          hitSlop={8}
          style={({ pressed }) => [styles.settingsIconBtn, pressed && styles.pressed]}
        >
          <Ionicons name="settings-outline" size={20} color={BW.fg} />
        </Pressable>
      </View>

      <FadeSlideIn key={activeTab} offsetY={6} duration={180}>
        {activeTab === "today" ? (
          <TodayView
            onOpenInbox={() => setActiveTab("inbox")}
            onOpenConflicts={() => router.push("/sync-conflicts")}
          />
        ) : null}
        {activeTab === "inbox" ? <InboxView /> : null}
        {activeTab === "modules" ? (
          <View style={styles.modulesContainer}>
            <SectionLabel label="Enabled" />
            {enabledReady.length === 0 ? (
              <Card>
                <Text variant="muted">No implemented modules enabled.</Text>
              </Card>
            ) : (
              <ListGroup>
                {enabledReady.map((mod, idx) => (
                  <ListRow
                    key={mod.id}
                    label={mod.name}
                    subtitle={mod.description}
                    value="Active"
                    chevron
                    isLast={idx === enabledReady.length - 1}
                    onPress={() => {
                      if (mod.route === "/") {
                        setActiveTab("today");
                      } else {
                        router.push(mod.route);
                      }
                    }}
                  />
                ))}
              </ListGroup>
            )}

            {upcomingModules.length > 0 ? (
              <>
                <SectionLabel label="Upcoming" />
                <ListGroup>
                  {upcomingModules.map((mod, idx) => (
                    <ListRow
                      key={mod.id}
                      label={mod.name}
                      subtitle={mod.description}
                      value={mod.roadmapSlice}
                      chevron
                      isLast={idx === upcomingModules.length - 1}
                      onPress={() => router.push(`/modules/${mod.id}`)}
                    />
                  ))}
                </ListGroup>
              </>
            ) : null}

            <Button
              label="Customize Modules"
              variant="outline"
              onPress={() => {
                setReturnRouteAfterModules("authenticated");
                router.push("/setup/modules");
              }}
            />
          </View>
        ) : null}
      </FadeSlideIn>

      <ModuleSwitcherModal visible={switcherOpen} onClose={() => setSwitcherOpen(false)} />
    </Screen>
  );
}

const styles = StyleSheet.create({
  topBar: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    marginBottom: 4,
  },
  brandRow: { flexDirection: "row", alignItems: "center", gap: 10 },
  logoSmall: {
    width: 30,
    height: 30,
    borderRadius: 8,
    backgroundColor: BW.invertedBg,
    alignItems: "center",
    justifyContent: "center",
  },
  logoText: { color: BW.invertedFg, fontSize: 14, fontWeight: "800" },
  settingsIconBtn: {
    width: 36,
    height: 36,
    borderRadius: 10,
    borderWidth: 1,
    borderColor: BW.border,
    backgroundColor: BW.surface,
    alignItems: "center",
    justifyContent: "center",
  },
  pressed: { opacity: 0.7 },
  modulesContainer: { gap: 14 },
  tabBar: {
    flexDirection: "row",
    gap: 8,
  },
  tabItem: {
    flex: 1,
    paddingVertical: 11,
    borderRadius: 10,
    borderWidth: 1,
    borderColor: BW.border,
    backgroundColor: BW.surface,
    alignItems: "center",
    justifyContent: "center",
  },
  tabItemActive: {
    backgroundColor: BW.invertedBg,
    borderColor: BW.invertedBg,
  },
  tabLabel: {
    fontSize: 13,
    fontWeight: "600",
    color: BW.fg,
  },
  tabLabelActive: {
    color: BW.invertedFg,
  },
});
