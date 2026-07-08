import { StyleSheet, Text, View } from "react-native";
import { BW } from "../../theme/bw";

export function Badge({
  label,
  inverted = false,
}: {
  label: string;
  inverted?: boolean;
}) {
  return (
    <View style={[styles.badge, inverted && styles.inverted]}>
      <Text numberOfLines={1} style={[styles.text, inverted && styles.textInverted]}>
        {label}
      </Text>
    </View>
  );
}

export function Separator() {
  return <View style={styles.separator} />;
}

const styles = StyleSheet.create({
  badge: {
    borderWidth: 1,
    borderColor: BW.borderStrong,
    backgroundColor: BW.surfaceAlt,
    paddingHorizontal: 9,
    paddingVertical: 4,
    borderRadius: 999,
    alignSelf: "flex-start",
  },
  inverted: { backgroundColor: BW.invertedBg, borderColor: BW.invertedBg },
  text: { color: BW.fg, fontSize: 11, fontWeight: "600", letterSpacing: 0.3 },
  textInverted: { color: BW.invertedFg },
  separator: { height: 1, backgroundColor: BW.border },
});
