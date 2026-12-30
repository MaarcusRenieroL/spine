import { Ionicons } from "@expo/vector-icons";
import { Text as RNText, StyleSheet, View } from "react-native";
import { MONO_FONT, TABULAR_NUMS, useThemePalette, useThemedStyles } from "../../theme/bw";
import type { ThemePalette } from "../../theme/themes";
import { HudCard, ProgressBar } from "./primitives";
import type { DailyBossState, RpgAttributesResult } from "./rank";

export function DailyBossCard({ boss }: { boss: DailyBossState }) {
  const palette = useThemePalette();
  const styles = useThemedStyles(createStyles);
  const bossTone = boss.defeated ? palette.success : palette.danger;

  return (
    <HudCard accent={bossTone} style={styles.card}>
      <View style={styles.headerRow}>
        <View style={styles.titleBlock}>
          <View style={styles.tagRow}>
            <View
              style={[
                styles.rankPill,
                {
                  borderColor: bossTone,
                  backgroundColor: boss.defeated
                    ? "rgba(0, 255, 163, 0.14)"
                    : palette.dangerSurface,
                },
              ]}
            >
              <Ionicons name={boss.defeated ? "trophy" : "skull"} size={11} color={bossTone} />
              <RNText style={[styles.rankPillText, { color: bossTone }]}>
                {boss.defeated ? "BOSS SLAIN" : `DAILY RAID · ${boss.rank}`}
              </RNText>
            </View>
            <RNText style={[styles.bountyText, { color: palette.warning }, TABULAR_NUMS]}>
              +{boss.bonusXp} XP BOUNTY
            </RNText>
          </View>
          <RNText style={styles.bossName} numberOfLines={1}>
            {boss.name}
          </RNText>
        </View>
      </View>

      <View style={styles.hpWrap}>
        <ProgressBar pct={boss.defeated ? 100 : boss.hpPct} color={bossTone} height={11} />
        <View style={styles.hpFooter}>
          <RNText style={[styles.hpText, { color: bossTone }, TABULAR_NUMS]}>
            {boss.defeated
              ? "CLEARED · ALL DAILY DAMAGE DEALT"
              : `HP ${boss.currentHp} / ${boss.maxHp}`}
          </RNText>
          <RNText style={[styles.dmgText, TABULAR_NUMS]}>{boss.damageDealt} DMG</RNText>
        </View>
      </View>
    </HudCard>
  );
}

export function RpgAttributesCard({
  status,
  accent,
}: {
  status: RpgAttributesResult;
  accent?: string;
}) {
  const palette = useThemePalette();
  const styles = useThemedStyles(createStyles);
  const tone = accent ?? palette.accent;

  return (
    <HudCard accent={tone} style={styles.card}>
      <View style={styles.statusHeader}>
        <View style={styles.statusLeft}>
          <Ionicons name="shield-half-outline" size={15} color={tone} />
          <RNText style={[styles.statusKicker, { color: tone }]}>PLAYER STATUS WINDOW</RNText>
        </View>
        <View
          style={[styles.pwrBadge, { borderColor: tone, backgroundColor: palette.bgSecondary }]}
        >
          <RNText style={[styles.pwrText, { color: tone }, TABULAR_NUMS]}>
            PWR {status.powerRating}
          </RNText>
        </View>
      </View>

      <View style={styles.attrGrid}>
        {status.attributes.map((attr) => (
          <View key={attr.code} style={styles.attrCell}>
            <View style={styles.attrTop}>
              <RNText style={[styles.attrCode, { color: attr.color }]}>{attr.code}</RNText>
              <RNText style={[styles.attrVal, TABULAR_NUMS]}>{attr.value}</RNText>
            </View>
            <View style={styles.attrBarTrack}>
              <View
                style={[
                  styles.attrBarFill,
                  { width: `${attr.value}%`, backgroundColor: attr.color },
                ]}
              />
            </View>
            <RNText style={styles.attrName} numberOfLines={1}>
              {attr.name}
            </RNText>
          </View>
        ))}
      </View>
    </HudCard>
  );
}

const createStyles = (palette: ThemePalette) =>
  StyleSheet.create({
    card: { gap: 11 },
    headerRow: { flexDirection: "row", alignItems: "center", justifyContent: "space-between" },
    titleBlock: { flex: 1, gap: 5 },
    tagRow: { flexDirection: "row", alignItems: "center", justifyContent: "space-between", gap: 8 },
    rankPill: {
      flexDirection: "row",
      alignItems: "center",
      gap: 5,
      paddingHorizontal: 8,
      paddingVertical: 3,
      borderRadius: 999,
      borderWidth: 1,
    },
    rankPillText: {
      fontFamily: MONO_FONT,
      fontSize: 9.5,
      fontWeight: "900",
      letterSpacing: 0.8,
    },
    bountyText: {
      fontFamily: MONO_FONT,
      fontSize: 10,
      fontWeight: "800",
      letterSpacing: 0.5,
    },
    bossName: {
      fontSize: 16,
      fontWeight: "900",
      letterSpacing: -0.3,
      color: palette.fg,
    },
    hpWrap: { gap: 5 },
    hpFooter: { flexDirection: "row", justifyContent: "space-between", alignItems: "center" },
    hpText: { fontFamily: MONO_FONT, fontSize: 10.5, fontWeight: "800" },
    dmgText: { fontFamily: MONO_FONT, fontSize: 10.5, fontWeight: "700", color: palette.fgMuted },
    statusHeader: { flexDirection: "row", alignItems: "center", justifyContent: "space-between" },
    statusLeft: { flexDirection: "row", alignItems: "center", gap: 6 },
    statusKicker: {
      fontFamily: MONO_FONT,
      fontSize: 10.5,
      fontWeight: "900",
      letterSpacing: 1,
    },
    pwrBadge: {
      paddingHorizontal: 9,
      paddingVertical: 3,
      borderRadius: 999,
      borderWidth: 1,
    },
    pwrText: { fontFamily: MONO_FONT, fontSize: 10.5, fontWeight: "900" },
    attrGrid: {
      flexDirection: "row",
      flexWrap: "wrap",
      gap: 8,
    },
    attrCell: {
      width: "31.5%",
      flexGrow: 1,
      borderRadius: 12,
      padding: 9,
      gap: 4,
      backgroundColor: palette.bgSecondary,
      borderWidth: 1,
      borderColor: palette.border,
    },
    attrTop: { flexDirection: "row", alignItems: "center", justifyContent: "space-between" },
    attrCode: { fontFamily: MONO_FONT, fontSize: 10.5, fontWeight: "900", letterSpacing: 0.6 },
    attrVal: { fontFamily: MONO_FONT, fontSize: 14, fontWeight: "900", color: palette.fg },
    attrBarTrack: {
      height: 4,
      borderRadius: 999,
      backgroundColor: palette.surfaceAlt,
      overflow: "hidden",
    },
    attrBarFill: { height: "100%", borderRadius: 999 },
    attrName: { fontSize: 10, fontWeight: "600", color: palette.fgMuted },
  });
