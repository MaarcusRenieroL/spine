import { Text as RNText, StyleSheet, View } from "react-native";
import { MONO_FONT, useThemePalette, useThemedStyles } from "../../theme/bw";
import type { ThemePalette } from "../../theme/themes";

/**
 * Pure React Native circular progress ring using two clipped half-circle arcs.
 * Avoids native SVG dependencies while rendering a crisp Life Reset-style ring.
 */
export function ProgressRing({
  size = 76,
  strokeWidth = 7,
  progressPct,
  label,
  sublabel,
  trackColor,
  fillColor,
  textColor,
}: {
  size?: number;
  strokeWidth?: number;
  progressPct: number;
  label?: string;
  sublabel?: string;
  trackColor?: string;
  fillColor?: string;
  textColor?: string;
}) {
  const palette = useThemePalette();
  const styles = useThemedStyles(createStyles);
  const resolvedTrackColor = trackColor ?? palette.invertedBorder;
  const resolvedFillColor = fillColor ?? palette.invertedFg;
  const resolvedTextColor = textColor ?? palette.invertedFg;
  const clamped = Math.max(0, Math.min(100, progressPct));
  const half = size / 2;
  const rightRotation = clamped <= 50 ? (clamped / 50) * 180 - 135 : 45;
  const leftRotation = clamped <= 50 ? -135 : ((clamped - 50) / 50) * 180 - 135;

  return (
    <View style={[styles.container, { width: size, height: size }]}>
      {/* Base Track */}
      <View
        style={[
          styles.track,
          {
            width: size,
            height: size,
            borderRadius: half,
            borderWidth: strokeWidth,
            borderColor: resolvedTrackColor,
          },
        ]}
      />

      {/* Right Half */}
      <View style={[styles.halfClip, { width: half, height: size, left: half }]}>
        <View
          style={[
            styles.halfCircle,
            {
              width: size,
              height: size,
              borderRadius: half,
              borderWidth: strokeWidth,
              left: -half,
              borderTopColor: resolvedFillColor,
              borderRightColor: resolvedFillColor,
              borderBottomColor: "transparent",
              borderLeftColor: "transparent",
              transform: [{ rotate: `${rightRotation}deg` }],
            },
          ]}
        />
      </View>

      {/* Left Half */}
      {clamped > 50 ? (
        <View style={[styles.halfClip, { width: half, height: size, left: 0 }]}>
          <View
            style={[
              styles.halfCircle,
              {
                width: size,
                height: size,
                borderRadius: half,
                borderWidth: strokeWidth,
                left: 0,
                borderBottomColor: resolvedFillColor,
                borderLeftColor: resolvedFillColor,
                borderTopColor: "transparent",
                borderRightColor: "transparent",
                transform: [{ rotate: `${leftRotation}deg` }],
              },
            ]}
          />
        </View>
      ) : null}

      {/* Center Label */}
      <View style={styles.center}>
        <RNText style={[styles.label, { color: resolvedTextColor }]}>
          {label ?? `${Math.round(clamped)}%`}
        </RNText>
        {sublabel ? (
          <RNText style={[styles.sublabel, { color: resolvedTextColor }]}>{sublabel}</RNText>
        ) : null}
      </View>
    </View>
  );
}

const createStyles = (palette: ThemePalette) =>
  StyleSheet.create({
    container: {
      alignItems: "center",
      justifyContent: "center",
      position: "relative",
    },
    track: {
      position: "absolute",
    },
    halfClip: {
      position: "absolute",
      top: 0,
      overflow: "hidden",
    },
    halfCircle: {
      position: "absolute",
      top: 0,
    },
    center: {
      alignItems: "center",
      justifyContent: "center",
    },
    label: {
      fontFamily: MONO_FONT,
      fontSize: 15,
      fontWeight: "700",
      color: palette.invertedFg,
    },
    sublabel: {
      fontSize: 9,
      fontWeight: "600",
      opacity: 0.72,
      textTransform: "uppercase",
      letterSpacing: 0.5,
    },
  });
