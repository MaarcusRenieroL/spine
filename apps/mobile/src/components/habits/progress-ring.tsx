import { Text as RNText, StyleSheet, View } from "react-native";
import { BW, MONO_FONT } from "../../theme/bw";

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
  trackColor = "rgba(255,255,255,0.18)",
  fillColor = "#FFFFFF",
  textColor = "#FFFFFF",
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
            borderColor: trackColor,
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
              borderTopColor: fillColor,
              borderRightColor: fillColor,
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
                borderBottomColor: fillColor,
                borderLeftColor: fillColor,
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
        <RNText style={[styles.label, { color: textColor }]}>
          {label ?? `${Math.round(clamped)}%`}
        </RNText>
        {sublabel ? (
          <RNText style={[styles.sublabel, { color: textColor }]}>{sublabel}</RNText>
        ) : null}
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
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
    color: BW.invertedFg,
  },
  sublabel: {
    fontSize: 9,
    fontWeight: "600",
    opacity: 0.72,
    textTransform: "uppercase",
    letterSpacing: 0.5,
  },
});
