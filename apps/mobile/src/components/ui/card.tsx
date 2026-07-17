import type { ReactNode } from "react";
import { StyleSheet, View, type ViewStyle } from "react-native";
import { BW } from "../../theme/bw";
import { Text } from "./text";

export function Card({
  children,
  style,
}: {
  children: ReactNode;
  style?: ViewStyle;
}) {
  return <View style={[styles.card, style]}>{children}</View>;
}

export function CardHeader({ children }: { children: ReactNode }) {
  return <View style={styles.header}>{children}</View>;
}

export function CardTitle({ children }: { children: ReactNode }) {
  return <Text variant="subtitle">{children}</Text>;
}

export function CardDescription({ children }: { children: ReactNode }) {
  return <Text variant="muted">{children}</Text>;
}

export function CardContent({ children }: { children: ReactNode }) {
  return <View style={styles.content}>{children}</View>;
}

export function CardFooter({ children }: { children: ReactNode }) {
  return <View style={styles.footer}>{children}</View>;
}

const styles = StyleSheet.create({
  card: {
    backgroundColor: BW.surface,
    borderWidth: 1,
    borderColor: BW.border,
    borderRadius: 14,
    padding: 16,
    gap: 14,
    shadowColor: "#000000",
    shadowOpacity: 0.03,
    shadowRadius: 8,
    shadowOffset: { width: 0, height: 2 },
  },
  header: { gap: 4 },
  content: { gap: 12 },
  footer: { flexDirection: "row", alignItems: "center", gap: 10 },
});
