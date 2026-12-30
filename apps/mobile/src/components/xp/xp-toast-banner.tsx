import { Ionicons } from "@expo/vector-icons";
import { useEffect, useRef } from "react";
import {
  Animated,
  Modal,
  Pressable,
  Text as RNText,
  StyleSheet,
  Vibration,
  View,
} from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { useXpStore } from "../../state/xp-store";
import { MONO_FONT, TABULAR_NUMS, useThemePalette } from "../../theme/bw";
import { getHunterRank } from "../hud/rank";

export function XpToastBanner() {
  const insets = useSafeAreaInsets();
  const palette = useThemePalette();
  const lastToast = useXpStore((s) => s.lastToast);
  const dismissToast = useXpStore((s) => s.dismissToast);

  const translateY = useRef(new Animated.Value(-80)).current;
  const opacity = useRef(new Animated.Value(0)).current;
  const shockScale = useRef(new Animated.Value(0.7)).current;

  const isLevelUp = Boolean(lastToast?.levelUp);

  useEffect(() => {
    if (!lastToast) return;
    if (lastToast.levelUp) {
      shockScale.setValue(0.65);
      opacity.setValue(0);
      Vibration.vibrate([0, 60, 40, 120]);
      Animated.parallel([
        Animated.spring(shockScale, {
          toValue: 1,
          useNativeDriver: true,
          tension: 120,
          friction: 11,
        }),
        Animated.timing(opacity, {
          toValue: 1,
          duration: 220,
          useNativeDriver: true,
        }),
      ]).start();
      return;
    }

    translateY.setValue(-40);
    opacity.setValue(0);

    Animated.parallel([
      Animated.spring(translateY, {
        toValue: 0,
        useNativeDriver: true,
        tension: 180,
        friction: 18,
      }),
      Animated.timing(opacity, {
        toValue: 1,
        duration: 180,
        useNativeDriver: true,
      }),
    ]).start();

    const timer = setTimeout(() => {
      Animated.timing(opacity, {
        toValue: 0,
        duration: 200,
        useNativeDriver: true,
      }).start(() => dismissToast());
    }, 2400);

    return () => clearTimeout(timer);
  }, [lastToast, dismissToast, opacity, shockScale, translateY]);

  if (!lastToast) return null;

  if (isLevelUp) {
    const newLevel = lastToast.newLevel ?? 2;
    const rank = getHunterRank(newLevel);
    return (
      <Modal visible transparent animationType="fade" onRequestClose={dismissToast}>
        <View style={styles.levelBackdrop}>
          <Animated.View
            style={[
              styles.levelCard,
              {
                backgroundColor: palette.surface,
                borderColor: rank.color,
                shadowColor: rank.color,
                opacity,
                transform: [{ scale: shockScale }],
              },
            ]}
          >
            <View style={[styles.bracketTL, { borderColor: rank.color }]} />
            <View style={[styles.bracketTR, { borderColor: rank.color }]} />
            <View style={[styles.bracketBL, { borderColor: rank.color }]} />
            <View style={[styles.bracketBR, { borderColor: rank.color }]} />

            <View
              style={[styles.levelHalo, { backgroundColor: rank.glow, borderColor: rank.color }]}
            >
              <Ionicons name="trophy" size={34} color={rank.color} />
            </View>

            <RNText style={[styles.sysAlert, { color: rank.color }]}>
              [ SYSTEM NOTIFICATION ]
            </RNText>
            <RNText style={[styles.levelHeading, { color: palette.fg }]}>LEVEL UP!</RNText>
            <RNText style={[styles.levelNum, { color: rank.color }, TABULAR_NUMS]}>
              LEVEL {newLevel} · {rank.label.toUpperCase()}
            </RNText>
            <RNText style={[styles.levelSub, { color: palette.fgMuted }, TABULAR_NUMS]}>
              +{lastToast.deltaXp} XP awarded · Your attributes & daily power ceiling increased.
            </RNText>

            <Pressable
              onPress={dismissToast}
              style={[styles.claimBtn, { backgroundColor: rank.color }]}
            >
              <RNText style={[styles.claimText, { color: "#04070E" }]}>CLAIM POWER</RNText>
            </Pressable>
          </Animated.View>
        </View>
      </Modal>
    );
  }

  return (
    <View pointerEvents="box-none" style={[styles.wrap, { top: Math.max(14, insets.top + 8) }]}>
      <Animated.View style={{ transform: [{ translateY }], opacity }}>
        <Pressable
          onPress={dismissToast}
          style={[
            styles.pill,
            {
              backgroundColor: palette.surface,
              borderColor: palette.accent,
              shadowColor: palette.accent,
            },
          ]}
        >
          <Ionicons name="flash" size={15} color={palette.accent} />
          <RNText style={[styles.xpText, { color: palette.accent }, TABULAR_NUMS]}>
            +{lastToast.deltaXp} XP
          </RNText>
          <RNText style={[styles.labelText, { color: palette.fg }]} numberOfLines={1}>
            {lastToast.label}
          </RNText>
        </Pressable>
      </Animated.View>
    </View>
  );
}

const styles = StyleSheet.create({
  wrap: {
    position: "absolute",
    left: 16,
    right: 16,
    alignItems: "center",
    zIndex: 95,
  },
  pill: {
    flexDirection: "row",
    alignItems: "center",
    gap: 8,
    paddingHorizontal: 14,
    paddingVertical: 9,
    borderRadius: 999,
    borderWidth: 1.5,
    maxWidth: 340,
    shadowOpacity: 0.35,
    shadowRadius: 14,
    shadowOffset: { width: 0, height: 6 },
    elevation: 10,
  },
  xpText: {
    fontFamily: MONO_FONT,
    fontSize: 12,
    fontWeight: "900",
  },
  labelText: {
    fontSize: 12.5,
    fontWeight: "700",
    flexShrink: 1,
  },
  levelBackdrop: {
    flex: 1,
    backgroundColor: "rgba(2, 4, 12, 0.82)",
    alignItems: "center",
    justifyContent: "center",
    padding: 24,
  },
  levelCard: {
    width: "100%",
    maxWidth: 340,
    borderRadius: 24,
    borderWidth: 2,
    padding: 24,
    alignItems: "center",
    gap: 12,
    shadowOpacity: 0.45,
    shadowRadius: 24,
    shadowOffset: { width: 0, height: 8 },
    elevation: 14,
  },
  bracketTL: {
    position: "absolute",
    top: 10,
    left: 10,
    width: 14,
    height: 14,
    borderTopWidth: 2,
    borderLeftWidth: 2,
  },
  bracketTR: {
    position: "absolute",
    top: 10,
    right: 10,
    width: 14,
    height: 14,
    borderTopWidth: 2,
    borderRightWidth: 2,
  },
  bracketBL: {
    position: "absolute",
    bottom: 10,
    left: 10,
    width: 14,
    height: 14,
    borderBottomWidth: 2,
    borderLeftWidth: 2,
  },
  bracketBR: {
    position: "absolute",
    bottom: 10,
    right: 10,
    width: 14,
    height: 14,
    borderBottomWidth: 2,
    borderRightWidth: 2,
  },
  levelHalo: {
    width: 72,
    height: 72,
    borderRadius: 24,
    borderWidth: 2,
    alignItems: "center",
    justifyContent: "center",
    marginTop: 6,
  },
  sysAlert: {
    fontFamily: MONO_FONT,
    fontSize: 11,
    fontWeight: "900",
    letterSpacing: 1.5,
  },
  levelHeading: {
    fontSize: 32,
    fontWeight: "900",
    letterSpacing: -0.6,
  },
  levelNum: {
    fontFamily: MONO_FONT,
    fontSize: 13,
    fontWeight: "900",
    letterSpacing: 0.8,
  },
  levelSub: {
    fontSize: 13,
    textAlign: "center",
    lineHeight: 19,
  },
  claimBtn: {
    width: "100%",
    height: 46,
    borderRadius: 14,
    alignItems: "center",
    justifyContent: "center",
    marginTop: 6,
  },
  claimText: {
    fontFamily: MONO_FONT,
    fontSize: 13,
    fontWeight: "900",
    letterSpacing: 1.2,
  },
});
