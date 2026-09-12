import { Ionicons } from "@expo/vector-icons";
import { usePathname, useRouter } from "expo-router";
import { Modal, Pressable, Text as RNText, ScrollView, StyleSheet, View } from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import { MODULE_CATALOG, type ModuleCatalogEntry } from "../lib/modules";
import { useAuthStore } from "../state/auth-store";
import { useInboxStore } from "../state/inbox-store";
import { useVaultKeyStore } from "../state/vault-key-store";
import { BW } from "../theme/bw";
import { ListGroup, ListRow, SectionLabel } from "./primitives";
import { Badge, Button, Text } from "./ui";

export function ModuleSwitcherModal({
  visible,
  onClose,
}: {
  visible: boolean;
  onClose: () => void;
}) {
  const router = useRouter();
  const pathname = usePathname();
  const enabledModules = useAuthStore((s) => s.enabledModules);
  const setReturnRouteAfterModules = useAuthStore((s) => s.setReturnRouteAfterModules);
  const pendingInbox = useInboxStore((s) => s.counts.pending);
  const vaultConfigured = useVaultKeyStore((s) => s.configured);
  const vaultUnlocked = useVaultKeyStore((s) => s.unlocked);

  const selectedEntries = enabledModules
    .map((id) => MODULE_CATALOG[id])
    .filter((entry): entry is ModuleCatalogEntry => Boolean(entry));

  const activeModules = selectedEntries.filter((m) => m.implemented);
  const upcomingModules = selectedEntries.filter((m) => !m.implemented);

  const navigateTo = (route: string, replace = false) => {
    onClose();
    if (pathname === route) return;
    if (replace) {
      router.replace(route);
    } else {
      router.push(route);
    }
  };

  const getModuleBadge = (mod: ModuleCatalogEntry): string => {
    if (mod.id === "vault") {
      if (!vaultConfigured) return "Setup";
      return vaultUnlocked ? "Unlocked" : "Locked";
    }
    if (mod.id === "today" && pendingInbox > 0) {
      return `${pendingInbox} inbox`;
    }
    return "Active";
  };

  return (
    <Modal visible={visible} animationType="slide" transparent onRequestClose={onClose}>
      <View style={styles.backdrop}>
        <SafeAreaView style={styles.sheet} edges={["bottom"]}>
          <View style={styles.header}>
            <View style={styles.headerTitleRow}>
              <View style={styles.logoSmall}>
                <RNText style={styles.logoText}>S</RNText>
              </View>
              <Text variant="subtitle">Switch Module</Text>
            </View>
            <Pressable onPress={onClose} hitSlop={10} style={styles.closeBtn}>
              <Ionicons name="close" size={20} color={BW.fg} />
            </Pressable>
          </View>

          <ScrollView contentContainerStyle={styles.content} showsVerticalScrollIndicator={false}>
            <SectionLabel label="Quick Navigation" />
            <ListGroup>
              <ListRow
                label="Today & Inbox"
                subtitle="Daily command center & capture"
                value={pendingInbox > 0 ? `${pendingInbox} pending` : "Home"}
                chevron
                onPress={() => navigateTo("/", true)}
              />
              <ListRow
                label="Vault"
                subtitle="Passwords, TOTP, generator & Watchtower"
                value={!vaultConfigured ? "Setup" : vaultUnlocked ? "Unlocked" : "Locked"}
                chevron
                onPress={() => navigateTo("/vault")}
              />
              <ListRow
                label="Settings"
                subtitle="Account, sync, security & appearance"
                chevron
                isLast
                onPress={() => navigateTo("/settings")}
              />
            </ListGroup>

            {activeModules.length > 0 ? (
              <>
                <SectionLabel label="Enabled Active Modules" />
                <ListGroup>
                  {activeModules.map((mod, idx) => (
                    <ListRow
                      key={mod.id}
                      label={mod.name}
                      subtitle={mod.description}
                      value={getModuleBadge(mod)}
                      chevron
                      isLast={idx === activeModules.length - 1}
                      onPress={() => navigateTo(mod.route, mod.route === "/")}
                    />
                  ))}
                </ListGroup>
              </>
            ) : null}

            {upcomingModules.length > 0 ? (
              <>
                <SectionLabel label="Enabled Upcoming Modules" />
                <ListGroup>
                  {upcomingModules.map((mod, idx) => (
                    <ListRow
                      key={mod.id}
                      label={mod.name}
                      subtitle={mod.description}
                      right={<Badge label={mod.roadmapSlice} />}
                      chevron
                      isLast={idx === upcomingModules.length - 1}
                      onPress={() => navigateTo(mod.route)}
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
                navigateTo("/setup/modules");
              }}
            />
          </ScrollView>
        </SafeAreaView>
      </View>
    </Modal>
  );
}

const styles = StyleSheet.create({
  backdrop: {
    flex: 1,
    backgroundColor: "rgba(0,0,0,0.45)",
    justifyContent: "flex-end",
  },
  sheet: {
    backgroundColor: BW.bg,
    borderTopLeftRadius: 20,
    borderTopRightRadius: 20,
    maxHeight: "85%",
    borderTopWidth: 1,
    borderColor: BW.border,
  },
  header: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    paddingHorizontal: 20,
    paddingVertical: 14,
    borderBottomWidth: 1,
    borderBottomColor: BW.border,
  },
  headerTitleRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: 10,
  },
  logoSmall: {
    width: 28,
    height: 28,
    borderRadius: 8,
    backgroundColor: BW.invertedBg,
    alignItems: "center",
    justifyContent: "center",
  },
  logoText: { color: BW.invertedFg, fontSize: 13, fontWeight: "800" },
  closeBtn: {
    width: 34,
    height: 34,
    borderRadius: 10,
    borderWidth: 1,
    borderColor: BW.border,
    backgroundColor: BW.surface,
    alignItems: "center",
    justifyContent: "center",
  },
  content: {
    paddingHorizontal: 20,
    paddingTop: 16,
    paddingBottom: 28,
    gap: 14,
  },
});
