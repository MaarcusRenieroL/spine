import { Ionicons } from "@expo/vector-icons";
import { usePathname, useRouter } from "expo-router";
import {
  Dimensions,
  Modal,
  Pressable,
  Text as RNText,
  ScrollView,
  StyleSheet,
  View,
} from "react-native";
import { SafeAreaView, useSafeAreaInsets } from "react-native-safe-area-context";
import { MODULE_CATALOG, MODULE_LIST, type ModuleCatalogEntry } from "../lib/modules";
import { useAuthStore } from "../state/auth-store";
import { MAX_STARRED_MODULES, useDockStore } from "../state/dock-store";
import { useInboxStore } from "../state/inbox-store";
import { useMacPilotStore } from "../state/mac-pilot-store";
import { useSyncStore } from "../state/sync-store";
import { useVaultKeyStore } from "../state/vault-key-store";
import { TABULAR_NUMS, useThemePalette, useThemedStyles } from "../theme/bw";
import { getModuleAccent } from "../theme/module-accents";
import type { ThemePalette } from "../theme/themes";
import { shouldShowBottomDock } from "./bottom-tab-bar";
import { ListGroup, ListRow, SectionLabel } from "./primitives";
import { Badge, Button, Text } from "./ui";

/** Fraction of the screen the module sheet may occupy. */
const SHEET_HEIGHT_RATIO = 0.88;
/** Height of the sheet's fixed header row: 14 + 14 padding + 34 content + 1 border. */
const SHEET_HEADER_HEIGHT = 63;

export function ModuleSwitcherModal({
  visible,
  onClose,
}: {
  visible: boolean;
  onClose: () => void;
}) {
  const styles = useThemedStyles(createStyles);
  const insets = useSafeAreaInsets();
  const router = useRouter();
  const pathname = usePathname();
  const palette = useThemePalette();
  const enabledModules = useAuthStore((s) => s.enabledModules);
  const setReturnRouteAfterModules = useAuthStore((s) => s.setReturnRouteAfterModules);
  const pendingInbox = useInboxStore((s) => s.counts.pending);
  const vaultConfigured = useVaultKeyStore((s) => s.configured);
  const vaultUnlocked = useVaultKeyStore((s) => s.unlocked);
  const macDaemonUrl = useMacPilotStore((s) => s.daemonUrl);
  const macWsConnected = useMacPilotStore((s) => s.wsConnected);
  const syncStatus = useSyncStore((s) => s.status);
  const syncPending = useSyncStore((s) => s.pendingCount);
  const starredModules = useDockStore((s) => s.starredModules);
  const dockHint = useDockStore((s) => s.dockHint);
  const toggleStarModule = useDockStore((s) => s.toggleStarModule);
  const reorderStarredModule = useDockStore((s) => s.reorderStarredModule);

  const enabledSet = new Set(enabledModules);
  const selectedEntries = MODULE_LIST.filter(
    (mod) => enabledSet.has(mod.id) || (mod.implemented && mod.id === "mac-pilot"),
  );

  const activeModules = selectedEntries.filter((m) => m.implemented && m.id !== "today");
  const upcomingModules = selectedEntries.filter((m) => !m.implemented);

  const pinnedEntries = starredModules
    .map((id) => MODULE_CATALOG[id])
    .filter((entry): entry is ModuleCatalogEntry => Boolean(entry?.implemented));

  const navigateTo = (route: string, replace = false) => {
    onClose();
    if (pathname === route) return;
    if (replace || shouldShowBottomDock(route)) {
      router.replace(route);
    } else {
      router.push(route);
    }
  };

  // The ScrollView carries its own numeric height bound. Relying on the sheet's
  // maxHeight plus flexShrink leaves the list laid out at full content height, so
  // the sheet merely clips it and nothing below the fold can be reached. This is
  // the same bound-the-scroll-view-directly pattern ui/select.tsx already uses.
  const scrollMaxHeight = Math.max(
    160,
    Math.round(Dimensions.get("window").height * SHEET_HEIGHT_RATIO) -
      SHEET_HEADER_HEIGHT -
      insets.bottom -
      8,
  );

  const getModuleBadge = (mod: ModuleCatalogEntry): string => {
    if (mod.id === "vault") {
      if (!vaultConfigured) return "Setup";
      return vaultUnlocked ? "Unlocked" : "Locked";
    }
    if (mod.id === "mac-pilot") {
      if (!macDaemonUrl) return "Setup";
      return macWsConnected ? "Online" : "Offline";
    }
    return "Active";
  };

  return (
    <Modal visible={visible} animationType="slide" transparent onRequestClose={onClose}>
      <View style={styles.backdrop}>
        <SafeAreaView
          style={[styles.sheet, { backgroundColor: palette.bg, borderColor: palette.border }]}
          edges={["bottom"]}
        >
          <View style={[styles.header, { borderBottomColor: palette.border }]}>
            <View style={styles.headerTitleRow}>
              <View style={[styles.logoSmall, { backgroundColor: palette.invertedBg }]}>
                <RNText style={[styles.logoText, { color: palette.invertedFg }]}>S</RNText>
              </View>
              <Text variant="subtitle">Switch Module</Text>
            </View>
            <Pressable
              onPress={onClose}
              hitSlop={10}
              style={[
                styles.closeBtn,
                { borderColor: palette.border, backgroundColor: palette.card },
              ]}
            >
              <Ionicons name="close" size={20} color={palette.fg} />
            </Pressable>
          </View>

          <ScrollView
            style={[styles.scroll, { maxHeight: scrollMaxHeight }]}
            contentContainerStyle={styles.content}
            showsVerticalScrollIndicator={false}
          >
            <SectionLabel label="Quick Jump" />
            <View style={styles.quickGrid}>
              <Pressable
                onPress={() => navigateTo("/", true)}
                style={({ pressed }) => [
                  styles.quickTile,
                  { backgroundColor: palette.card, borderColor: palette.border },
                  pressed && styles.pressed,
                ]}
              >
                <View
                  style={[
                    styles.quickIconBadge,
                    {
                      backgroundColor: getModuleAccent("today", palette.isDark).bg,
                      borderColor: getModuleAccent("today", palette.isDark).border,
                    },
                  ]}
                >
                  <Ionicons
                    name="sunny-outline"
                    size={17}
                    color={getModuleAccent("today", palette.isDark).fg}
                  />
                </View>
                <View style={styles.quickCopy}>
                  <RNText style={[styles.quickTitle, { color: palette.fg }]}>Today</RNText>
                  <RNText
                    style={[styles.quickSub, { color: palette.fgMuted }, TABULAR_NUMS]}
                    numberOfLines={1}
                  >
                    {pendingInbox > 0 ? `${pendingInbox} inbox` : "Command center"}
                  </RNText>
                </View>
              </Pressable>

              <Pressable
                onPress={() => navigateTo("/inbox")}
                style={({ pressed }) => [
                  styles.quickTile,
                  { backgroundColor: palette.card, borderColor: palette.border },
                  pressed && styles.pressed,
                ]}
              >
                <View
                  style={[
                    styles.quickIconBadge,
                    {
                      backgroundColor: getModuleAccent("email", palette.isDark).bg,
                      borderColor: getModuleAccent("email", palette.isDark).border,
                    },
                  ]}
                >
                  <Ionicons
                    name="file-tray-outline"
                    size={17}
                    color={getModuleAccent("email", palette.isDark).fg}
                  />
                </View>
                <View style={styles.quickCopy}>
                  <RNText style={[styles.quickTitle, { color: palette.fg }]}>Inbox</RNText>
                  <RNText
                    style={[styles.quickSub, { color: palette.fgMuted }, TABULAR_NUMS]}
                    numberOfLines={1}
                  >
                    {pendingInbox > 0 ? `${pendingInbox} pending` : "Quick capture"}
                  </RNText>
                </View>
              </Pressable>

              <Pressable
                onPress={() => navigateTo("/modules/end-of-day")}
                style={({ pressed }) => [
                  styles.quickTile,
                  { backgroundColor: palette.card, borderColor: palette.border },
                  pressed && styles.pressed,
                ]}
              >
                <View
                  style={[
                    styles.quickIconBadge,
                    {
                      backgroundColor: getModuleAccent("reviews", palette.isDark).bg,
                      borderColor: getModuleAccent("reviews", palette.isDark).border,
                    },
                  ]}
                >
                  <Ionicons
                    name="moon-outline"
                    size={17}
                    color={getModuleAccent("reviews", palette.isDark).fg}
                  />
                </View>
                <View style={styles.quickCopy}>
                  <RNText style={[styles.quickTitle, { color: palette.fg }]}>End of Day</RNText>
                  <RNText style={[styles.quickSub, { color: palette.fgMuted }]} numberOfLines={1}>
                    Daily review
                  </RNText>
                </View>
              </Pressable>

              <Pressable
                onPress={() => navigateTo("/settings")}
                style={({ pressed }) => [
                  styles.quickTile,
                  { backgroundColor: palette.card, borderColor: palette.border },
                  pressed && styles.pressed,
                ]}
              >
                <View
                  style={[
                    styles.quickIconBadge,
                    {
                      backgroundColor: getModuleAccent("settings", palette.isDark).bg,
                      borderColor: getModuleAccent("settings", palette.isDark).border,
                    },
                  ]}
                >
                  <Ionicons
                    name="settings-outline"
                    size={17}
                    color={getModuleAccent("settings", palette.isDark).fg}
                  />
                </View>
                <View style={styles.quickCopy}>
                  <RNText style={[styles.quickTitle, { color: palette.fg }]}>Settings</RNText>
                  <RNText
                    style={[styles.quickSub, { color: palette.fgMuted }, TABULAR_NUMS]}
                    numberOfLines={1}
                  >
                    {syncStatus === "error"
                      ? "Sync error"
                      : syncPending > 0
                        ? `${syncPending} queued`
                        : "Sync & security"}
                  </RNText>
                </View>
              </Pressable>
            </View>

            <SectionLabel
              label={`Pinned on Bottom Bar (${pinnedEntries.length}/${MAX_STARRED_MODULES})`}
            />
            {dockHint ? (
              <RNText style={[styles.hintText, { color: palette.danger }]}>{dockHint}</RNText>
            ) : null}
            {pinnedEntries.length === 0 ? (
              <View
                style={[
                  styles.emptyPinnedCard,
                  { backgroundColor: palette.card, borderColor: palette.border },
                ]}
              >
                <RNText style={[styles.emptyPinnedText, { color: palette.fgMuted }]}>
                  No modules pinned. Tap ☆ below to pin up to {MAX_STARRED_MODULES} modules.
                </RNText>
              </View>
            ) : (
              <ListGroup>
                {pinnedEntries.map((mod, idx) => {
                  const accent = getModuleAccent(mod.id, palette.isDark);
                  return (
                    <ListRow
                      key={mod.id}
                      label={mod.name}
                      subtitle={`Slot ${idx + 1} · ${mod.shortName}`}
                      left={
                        <View
                          style={[
                            styles.moduleIconSquircle,
                            { backgroundColor: accent.bg, borderColor: accent.border },
                          ]}
                        >
                          <Ionicons name={mod.icon} size={17} color={accent.fg} />
                        </View>
                      }
                      right={
                        <View style={styles.rowActions}>
                          <Pressable
                            onPress={(e) => {
                              e.stopPropagation();
                              void reorderStarredModule(mod.id, "left");
                            }}
                            disabled={idx === 0}
                            hitSlop={9}
                            accessibilityLabel={`Move ${mod.name} left`}
                            style={[
                              styles.reorderBtn,
                              { borderColor: palette.border, backgroundColor: palette.elevated },
                              idx === 0 && styles.reorderBtnDisabled,
                            ]}
                          >
                            <Ionicons name="chevron-back" size={15} color={palette.fg} />
                          </Pressable>
                          <Pressable
                            onPress={(e) => {
                              e.stopPropagation();
                              void reorderStarredModule(mod.id, "right");
                            }}
                            disabled={idx === pinnedEntries.length - 1}
                            hitSlop={9}
                            accessibilityLabel={`Move ${mod.name} right`}
                            style={[
                              styles.reorderBtn,
                              { borderColor: palette.border, backgroundColor: palette.elevated },
                              idx === pinnedEntries.length - 1 && styles.reorderBtnDisabled,
                            ]}
                          >
                            <Ionicons name="chevron-forward" size={15} color={palette.fg} />
                          </Pressable>
                          <Pressable
                            onPress={(e) => {
                              e.stopPropagation();
                              void toggleStarModule(mod.id);
                            }}
                            hitSlop={9}
                            accessibilityLabel={`Unstar ${mod.name}`}
                            style={styles.starBtn}
                          >
                            <Ionicons name="star" size={18} color={palette.fg} />
                          </Pressable>
                        </View>
                      }
                      isLast={idx === pinnedEntries.length - 1}
                      onPress={() => navigateTo(mod.route)}
                    />
                  );
                })}
              </ListGroup>
            )}

            {activeModules.length > 0 ? (
              <>
                <SectionLabel label="All Modules" />
                <ListGroup>
                  {activeModules.map((mod, idx) => {
                    const isStarred = starredModules.includes(mod.id);
                    const accent = getModuleAccent(mod.id, palette.isDark);
                    return (
                      <ListRow
                        key={mod.id}
                        label={mod.name}
                        subtitle={mod.description}
                        left={
                          <View
                            style={[
                              styles.moduleIconSquircle,
                              { backgroundColor: accent.bg, borderColor: accent.border },
                            ]}
                          >
                            <Ionicons name={mod.icon} size={17} color={accent.fg} />
                          </View>
                        }
                        right={
                          <View style={styles.rowActions}>
                            <RNText style={[styles.rowBadgeText, { color: palette.fgMuted }]}>
                              {getModuleBadge(mod)}
                            </RNText>
                            <Pressable
                              onPress={(e) => {
                                e.stopPropagation();
                                void toggleStarModule(mod.id);
                              }}
                              hitSlop={9}
                              accessibilityLabel={
                                isStarred ? `Unstar ${mod.name}` : `Star ${mod.name}`
                              }
                              style={styles.starBtn}
                            >
                              <Ionicons
                                name={isStarred ? "star" : "star-outline"}
                                size={18}
                                color={isStarred ? palette.fg : palette.fgSubtle}
                              />
                            </Pressable>
                          </View>
                        }
                        chevron
                        isLast={idx === activeModules.length - 1}
                        onPress={() => navigateTo(mod.route)}
                      />
                    );
                  })}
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

const createStyles = (palette: ThemePalette) =>
  StyleSheet.create({
    backdrop: {
      flex: 1,
      backgroundColor: "rgba(0,0,0,0.45)",
      justifyContent: "flex-end",
    },
    sheet: {
      backgroundColor: palette.bg,
      borderTopLeftRadius: 20,
      borderTopRightRadius: 20,
      maxHeight: "88%",
      borderTopWidth: 1,
      borderColor: palette.border,
    },
    header: {
      flexDirection: "row",
      alignItems: "center",
      justifyContent: "space-between",
      paddingHorizontal: 20,
      paddingVertical: 14,
      borderBottomWidth: 1,
      borderBottomColor: palette.border,
    },
    // Kept as a shrink allowance in case the sheet is ever given a definite
    // height; the effective bound comes from scrollMaxHeight above.
    scroll: {
      flexShrink: 1,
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
      backgroundColor: palette.invertedBg,
      alignItems: "center",
      justifyContent: "center",
    },
    logoText: { color: palette.invertedFg, fontSize: 13, fontWeight: "800" },
    closeBtn: {
      width: 34,
      height: 34,
      borderRadius: 10,
      borderWidth: 1,
      borderColor: palette.border,
      backgroundColor: palette.surface,
      alignItems: "center",
      justifyContent: "center",
    },
    content: {
      paddingHorizontal: 20,
      paddingTop: 16,
      paddingBottom: 28,
      gap: 14,
    },
    quickGrid: {
      flexDirection: "row",
      flexWrap: "wrap",
      gap: 10,
    },
    quickTile: {
      flexBasis: "47%",
      flexGrow: 1,
      flexDirection: "row",
      alignItems: "center",
      backgroundColor: palette.surface,
      borderWidth: 1,
      borderColor: palette.border,
      borderRadius: 16,
      padding: 13,
      gap: 11,
    },
    quickIconBadge: {
      width: 34,
      height: 34,
      borderRadius: 11,
      borderWidth: 1,
      backgroundColor: palette.surfaceAlt,
      alignItems: "center",
      justifyContent: "center",
    },
    moduleIconSquircle: {
      width: 34,
      height: 34,
      borderRadius: 11,
      borderWidth: 1,
      alignItems: "center",
      justifyContent: "center",
    },
    quickCopy: {
      flex: 1,
      gap: 1,
    },
    quickTitle: {
      fontSize: 13.5,
      fontWeight: "700",
      color: palette.fg,
    },
    quickSub: {
      fontSize: 11.5,
      color: palette.fgMuted,
    },
    pressed: {
      opacity: 0.72,
    },
    emptyPinnedCard: {
      backgroundColor: palette.surface,
      borderWidth: 1,
      borderColor: palette.border,
      borderRadius: 14,
      padding: 14,
    },
    emptyPinnedText: {
      fontSize: 12.5,
      color: palette.fgMuted,
    },
    hintText: {
      fontSize: 12,
      fontWeight: "600",
      color: palette.danger,
    },
    rowActions: {
      flexDirection: "row",
      alignItems: "center",
      gap: 6,
    },
    rowBadgeText: {
      fontSize: 12,
      color: palette.fgMuted,
      marginRight: 2,
    },
    reorderBtn: {
      width: 26,
      height: 26,
      borderRadius: 8,
      borderWidth: 1,
      borderColor: palette.border,
      backgroundColor: palette.surfaceAlt,
      alignItems: "center",
      justifyContent: "center",
    },
    reorderBtnDisabled: {
      opacity: 0.32,
    },
    starBtn: {
      padding: 4,
    },
  });
