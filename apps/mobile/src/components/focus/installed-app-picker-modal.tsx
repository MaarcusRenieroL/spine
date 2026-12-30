import { Ionicons } from "@expo/vector-icons";
import { useEffect, useMemo, useState } from "react";
import { Pressable, Text as RNText, StyleSheet, View } from "react-native";
import { type InstalledAppInfo, getInstalledApps } from "../../../modules/spine-blocker";
import { useThemePalette, useThemedStyles } from "../../theme/bw";
import type { ThemePalette } from "../../theme/themes";
import { BottomSheet, HudEmpty } from "../hud";
import { Button, Input } from "../ui";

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
    <BottomSheet
      visible={visible}
      tall
      title={title}
      subtitle={subtitle}
      onClose={onClose}
      footer={
        mode === "multi" ? (
          <Button
            label={`Save Allowlist (${selectedSet.size} apps)`}
            variant="accent"
            onPress={() => {
              onSaveMulti?.(Array.from(selectedSet));
              onClose();
            }}
          />
        ) : undefined
      }
    >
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
              onSubmitEditing={handleAddManual}
              returnKeyType="done"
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

      {filtered.length === 0 ? (
        <HudEmpty
          icon="apps-outline"
          title="No matching apps"
          hint="Try another search or enter the package name manually above."
        />
      ) : (
        <View style={styles.listContent}>
          {filtered.map((item) => {
            const isSelected = selectedSet.has(item.packageName.toLowerCase());
            return (
              <Pressable
                key={item.packageName}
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
          })}
        </View>
      )}
    </BottomSheet>
  );
}

const createStyles = (palette: ThemePalette) =>
  StyleSheet.create({
    searchWrap: {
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
      gap: 8,
    },
    appRow: {
      flexDirection: "row",
      alignItems: "center",
      justifyContent: "space-between",
      paddingHorizontal: 14,
      paddingVertical: 12,
      borderRadius: 16,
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
  });
