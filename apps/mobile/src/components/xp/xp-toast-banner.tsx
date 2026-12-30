import { Ionicons } from "@expo/vector-icons";
import { useEffect, useRef } from "react";
import { Animated, Pressable, Text as RNText, StyleSheet, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { useXpStore } from "../../state/xp-store";
import { MONO_FONT, TABULAR_NUMS, useThemePalette } from "../../theme/bw";

export function XpToastBanner() {
  const insets = useSafeAreaInsets();
  const palette = useThemePalette();
  const lastToast = useXpStore((s) => s.lastToast);
  const dismissToast = useXpStore((s) => s.dismissToast);

  const translateY = useRef(new Animated.Value(-80)).current;
  const opacity = useRef(new Animated.Value(0)).current;

  useEffect(() => {
    if (!lastToast) return;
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
  }, [lastToast, dismissToast, opacity, translateY]);

  if (!lastToast) return null;

  return (
    <View pointerEvents="box-none" style={[styles.wrap, { top: Math.max(14, insets.top + 8) }]}>
      <Animated.View style={{ transform: [{ translateY }], opacity }}>
        <Pressable
          onPress={dismissToast}
          style={[
            styles.pill,
            {
              backgroundColor: palette.invertedBg,
              borderColor: palette.accent,
            },
          ]}
        >
          <Ionicons
            name={lastToast.levelUp ? "trophy" : "flash"}
            size={15}
            color={palette.accent}
          />
          <RNText style={[styles.xpText, { color: palette.accent }, TABULAR_NUMS]}>
            +{lastToast.deltaXp} XP
          </RNText>
          <RNText style={[styles.labelText, { color: palette.invertedFg }]} numberOfLines={1}>
            {lastToast.levelUp ? `LEVEL UP · LVL ${lastToast.newLevel}!` : lastToast.label}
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
    shadowColor: "#000000",
    shadowOpacity: 0.25,
    shadowRadius: 14,
    shadowOffset: { width: 0, height: 6 },
    elevation: 10,
  },
  xpText: {
    fontFamily: MONO_FONT,
    fontSize: 12,
    fontWeight: "800",
  },
  labelText: {
    fontSize: 12.5,
    fontWeight: "700",
    flexShrink: 1,
  },
});
