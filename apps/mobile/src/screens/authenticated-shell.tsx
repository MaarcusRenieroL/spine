import { useEffect, useState } from "react";
import { Pressable, Text as RNText, StyleSheet, View } from "react-native";
import { ListGroup, ListRow, Screen, SectionLabel } from "../components/primitives";
import { Button, Card, Text } from "../components/ui";
import { MODULE_CATALOG } from "../schemas/inbox-schemas";
import { useAuthStore } from "../state/auth-store";
import { useInboxStore } from "../state/inbox-store";
import { BW } from "../theme/bw";
import { InboxView } from "./inbox-screen";
import { TodayView } from "./today-screen";

type ShellTab = "today" | "inbox" | "modules";

export function AuthenticatedShell() {
  const { enabledModules, setRoute, setReturnRouteAfterModules } = useAuthStore();
  const pendingCount = useInboxStore((s) => s.counts.pending);
  const loadInbox = useInboxStore((s) => s.loadInbox);

  const [activeTab, setActiveTab] = useState<ShellTab>("today");

  useEffect(() => {
    void loadInbox();
  }, [loadInbox]);

  const tabTitle =
    activeTab === "today" ? "Today" : activeTab === "inbox" ? "Universal Inbox" : "Modules";

  const activeModuleEntries = enabledModules
    .map((id) => MODULE_CATALOG[id])
    .filter((entry): entry is NonNullable<typeof entry> => Boolean(entry));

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
        <View style={styles.brandRow}>
          <View style={styles.logoSmall}>
            <RNText style={styles.logoText}>S</RNText>
          </View>
          <Text variant="subtitle">{tabTitle}</Text>
        </View>
        <Button label="Settings" variant="outline" size="sm" onPress={() => setRoute("settings")} />
      </View>

      {activeTab === "today" ? <TodayView onOpenInbox={() => setActiveTab("inbox")} /> : null}
      {activeTab === "inbox" ? <InboxView /> : null}
      {activeTab === "modules" ? (
        <View style={styles.modulesContainer}>
          <SectionLabel label={`${activeModuleEntries.length} Enabled Modules`} />
          {activeModuleEntries.length === 0 ? (
            <Card>
              <Text variant="muted">No modules enabled.</Text>
            </Card>
          ) : (
            <ListGroup>
              {activeModuleEntries.map((mod, idx) => (
                <ListRow
                  key={mod.id}
                  label={mod.name}
                  subtitle={mod.description}
                  value={mod.phase}
                  mono
                  isLast={idx === activeModuleEntries.length - 1}
                />
              ))}
            </ListGroup>
          )}
          <Button
            label="Customize Modules"
            variant="outline"
            onPress={() => {
              setReturnRouteAfterModules("authenticated");
              setRoute("module_onboarding");
            }}
          />
        </View>
      ) : null}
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
