import { Ionicons } from "@expo/vector-icons";
import { useEffect, useMemo, useState } from "react";
import { FlatList, Modal, Pressable, Text as RNText, StyleSheet, View } from "react-native";
import { type InstalledAppInfo, getInstalledApps } from "../../../modules/spine-blocker";
import { useThemePalette, useThemedStyles } from "../../theme/bw";
import type { ThemePalette } from "../../theme/themes";
import { ModalSafeArea } from "../primitives";
import { Button, Input, Text } from "../ui";

const FALLBACK_POPULAR_APPS: InstalledAppInfo[] = [
  { packageName: "com.instagram.android", label: "Instagram" },
  { packageName: "com.google.android.youtube", label: "YouTube" },
  { packageName: "com.zhiliaoapp.musically", label: "TikTok" },
  { packageName: "com.twitter.android", label: "X (Twitter)" },
  { packageName: "com.reddit.frontpage", label: "Reddit" },
  { packageName: "com.whatsapp", label: "WhatsApp" },
  { packageName: "org.telegram.messenger", label: "Telegram" },
  { packageName: "com.discord", label: "Discord" },
  { packageName: "com.spotify.music", label: "Spotify" },
  { packageName: "com.netflix.mediaclient", label: "Netflix" },
];

export function InstalledAppPickerModal({
  visible,
  mode,
  title,
  subtitle,
  selectedPackages = [],
  onClose,
  onSelectSingle,
  onSaveMulti,
}: {
  visible: boolean;
  mode: "single" | "multi";
  title: string;
  subtitle?: string;
  selectedPackages?: string[];
  onClose: () => void;
  onSelectSingle?: (app: InstalledAppInfo) => void;
  onSaveMulti?: (packages: string[]) => void;
}) {
  const palette = useThemePalette();
  const styles = useThemedStyles(createStyles);
  const [query, setQuery] = useState("");
  const [manualPkg, setManualPkg] = useState("");
  const [installed, setInstalled] = useState<InstalledAppInfo[]>([]);
  const [selectedSet, setSelectedSet] = useState<Set<string>>(new Set());

  useEffect(() => {
    if (!visible) return;
    setQuery("");
    setManualPkg("");
    setSelectedSet(new Set(selectedPackages.map((p) => p.toLowerCase())));
    const nativeApps = getInstalledApps();
    setInstalled(nativeApps.length > 0 ? nativeApps : FALLBACK_POPULAR_APPS);
  }, [visible, selectedPackages]);

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q) return installed;
    return installed.filter(
      (a) => a.label.toLowerCase().includes(q) || a.packageName.toLowerCase().includes(q),
    );
  }, [installed, query]);

  function toggleMulti(pkg: string) {
    const lower = pkg.toLowerCase();
    setSelectedSet((prev) => {
      const next = new Set(prev);
      if (next.has(lower)) next.delete(lower);
      else next.add(lower);
      return next;
    });
  }

  function handleAddManual() {
    const clean = manualPkg.trim().toLowerCase();
    if (!clean) return;
    if (mode === "single") {
      onSelectSingle?.({ packageName: clean, label: clean });
      onClose();
      return;
    }
    setSelectedSet((prev) => new Set([...prev, clean]));
    setManualPkg("");
  }

  return (
    <Modal visible={visible} animationType="slide" onRequestClose={onClose}>
      <ModalSafeArea style={styles.root}>
        <View style={styles.header}>
          <View style={styles.headerText}>
            <Text variant="title">{title}</Text>
            {subtitle ? <Text variant="muted">{subtitle}</Text> : null}
          </View>
          <Button label="Close" variant="ghost" size="sm" onPress={onClose} />
        </View>

        <View style={styles.searchWrap}>
          <Input
            value={query}
            onChangeText={setQuery}
            placeholder="Search installed apps or package..."
            autoCapitalize="none"
          />
          <View style={styles.manualRow}>
            <View style={styles.manualInput}>
              <Input
                value={manualPkg}
                onChangeText={setManualPkg}
                placeholder="Or enter package (e.g. com.reddit.frontpage)"
                autoCapitalize="none"
              />
            </View>
            <Button
              label={mode === "single" ? "Pick" : "Add"}
              variant="outline"
              size="sm"
              onPress={handleAddManual}
            />
          </View>
        </View>

        <FlatList
          data={filtered}
          keyExtractor={(item) => item.packageName}
          contentContainerStyle={styles.listContent}
          renderItem={({ item }) => {
            const isSelected = selectedSet.has(item.packageName.toLowerCase());
            return (
              <Pressable
                onPress={() => {
                  if (mode === "single") {
                    onSelectSingle?.(item);
                    onClose();
                  } else {
                    toggleMulti(item.packageName);
                  }
                }}
                style={({ pressed }) => [
                  styles.appRow,
                  {
                    backgroundColor: isSelected ? palette.surfaceAlt : palette.surface,
                    borderColor: isSelected ? palette.accent : palette.border,
                  },
                  pressed && { opacity: 0.78 },
                ]}
              >
                <View style={styles.appInfo}>
                  <RNText style={styles.appLabel} numberOfLines={1}>
                    {item.label}
                  </RNText>
                  <RNText style={styles.appPkg} numberOfLines={1}>
                    {item.packageName}
                  </RNText>
                </View>
                {mode === "multi" ? (
                  <Ionicons
                    name={isSelected ? "checkbox" : "square-outline"}
                    size={22}
                    color={isSelected ? palette.accent : palette.fgMuted}
                  />
                ) : (
                  <Ionicons name="arrow-forward-circle-outline" size={22} color={palette.accent} />
                )}
              </Pressable>
            );
          }}
        />

        {mode === "multi" ? (
          <View style={styles.footer}>
            <Button
              label={`Save Allowlist (${selectedSet.size} apps)`}
              onPress={() => {
                onSaveMulti?.(Array.from(selectedSet));
                onClose();
              }}
            />
          </View>
        ) : null}
      </ModalSafeArea>
    </Modal>
  );
}

const createStyles = (palette: ThemePalette) =>
  StyleSheet.create({
    root: {
      flex: 1,
      backgroundColor: palette.bg,
    },
    header: {
      flexDirection: "row",
      alignItems: "center",
      justifyContent: "space-between",
      paddingHorizontal: 18,
      paddingTop: 12,
      paddingBottom: 10,
      borderBottomWidth: 1,
      borderBottomColor: palette.border,
    },
    headerText: {
      flex: 1,
      gap: 2,
    },
    searchWrap: {
      padding: 16,
      gap: 10,
    },
    manualRow: {
      flexDirection: "row",
      alignItems: "center",
      gap: 8,
    },
    manualInput: {
      flex: 1,
    },
    listContent: {
      paddingHorizontal: 16,
      paddingBottom: 24,
      gap: 8,
    },
    appRow: {
      flexDirection: "row",
      alignItems: "center",
      justifyContent: "space-between",
      paddingHorizontal: 14,
      paddingVertical: 12,
      borderRadius: 14,
      borderWidth: 1,
      gap: 12,
    },
    appInfo: {
      flex: 1,
      gap: 2,
    },
    appLabel: {
      fontSize: 14.5,
      fontWeight: "700",
      color: palette.fg,
    },
    appPkg: {
      fontSize: 11.5,
      color: palette.fgMuted,
    },
    footer: {
      padding: 16,
      borderTopWidth: 1,
      borderTopColor: palette.border,
      backgroundColor: palette.surface,
    },
  });
