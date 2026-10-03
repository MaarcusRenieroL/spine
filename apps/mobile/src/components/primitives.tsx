import { type ReactNode, useEffect, useRef, useState } from "react";
import {
  ActivityIndicator,
  Animated,
  KeyboardAvoidingView,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  Switch,
  Text,
  TextInput,
  type TextInputProps,
  View,
  type ViewStyle,
} from "react-native";
import { SafeAreaView, useSafeAreaInsets } from "react-native-safe-area-context";
import { BW, MONO_FONT } from "../theme/bw";

export function NavHeader({
  title,
  onBack,
  right,
}: {
  title?: string;
  onBack?: () => void;
  right?: ReactNode;
}) {
  return (
    <View style={styles.navHeader}>
      <View style={styles.navSide}>
        {onBack ? (
          <Pressable onPress={onBack} hitSlop={10} style={styles.backBtn}>
            <Text style={styles.backArrow}>‹</Text>
            <Text style={styles.backLabel}>Back</Text>
          </Pressable>
        ) : null}
      </View>
      <View style={styles.navCenter}>
        {title ? (
          <Text style={styles.navTitle} numberOfLines={1}>
            {title}
          </Text>
        ) : null}
      </View>
      <View style={[styles.navSide, styles.navRight]}>{right}</View>
    </View>
  );
}

export function Screen({
  children,
  header,
  footer,
  footerFlush = false,
  scroll = true,
  contentStyle,
}: {
  children: ReactNode;
  header?: ReactNode;
  footer?: ReactNode;
  footerFlush?: boolean;
  scroll?: boolean;
  contentStyle?: ViewStyle;
}) {
  const inner = scroll ? (
    <ScrollView
      contentContainerStyle={[styles.scrollContent, contentStyle]}
      keyboardShouldPersistTaps="handled"
      showsVerticalScrollIndicator={false}
    >
      {children}
    </ScrollView>
  ) : (
    <View style={[styles.fixedContent, contentStyle]}>{children}</View>
  );

  return (
    <SafeAreaView style={styles.safeArea} edges={["top", "left", "right", "bottom"]}>
      {header}
      <KeyboardAvoidingView
        style={styles.flex}
        behavior={Platform.OS === "ios" ? "padding" : undefined}
      >
        {inner}
        {footer ? (
          <View style={footerFlush ? styles.footerFlush : styles.footer}>{footer}</View>
        ) : null}
      </KeyboardAvoidingView>
    </SafeAreaView>
  );
}

/**
 * Full-screen React Native `<Modal>` creates a separate UIWindow on iOS where
 * `<SafeAreaView>` may ignore Dynamic Island / status-bar insets. Applying
 * `useSafeAreaInsets()` explicitly keeps modal headers below the status bar.
 */
export function ModalSafeArea({
  children,
  style,
}: {
  children: ReactNode;
  style?: ViewStyle;
}) {
  const insets = useSafeAreaInsets();
  return (
    <View
      style={[styles.safeArea, { paddingTop: insets.top, paddingBottom: insets.bottom }, style]}
    >
      {children}
    </View>
  );
}

export function Card({
  children,
  style,
}: {
  children: ReactNode;
  style?: ViewStyle;
}) {
  return <View style={[styles.card, style]}>{children}</View>;
}

export function SectionLabel({ label }: { label: string }) {
  return <Text style={styles.sectionLabel}>{label}</Text>;
}

export function ListGroup({ children }: { children: ReactNode }) {
  return <View style={styles.listGroup}>{children}</View>;
}

export function ListRow({
  label,
  subtitle,
  value,
  onPress,
  chevron = false,
  isLast = false,
  right,
  mono = false,
}: {
  label: string;
  subtitle?: string;
  value?: string;
  onPress?: () => void;
  chevron?: boolean;
  isLast?: boolean;
  right?: ReactNode;
  mono?: boolean;
}) {
  const content = (
    <View style={[styles.listRow, !isLast && styles.listRowBorder]}>
      <View style={styles.flex}>
        <Text style={styles.listRowLabel}>{label}</Text>
        {subtitle ? <Text style={styles.listRowSubtitle}>{subtitle}</Text> : null}
      </View>
      <View style={styles.listRowRight}>
        {value ? (
          <Text style={[styles.listRowValue, mono && styles.monoText]} numberOfLines={1}>
            {value}
          </Text>
        ) : null}
        {right}
        {chevron ? <Text style={styles.chevron}>›</Text> : null}
      </View>
    </View>
  );

  const scale = useRef(new Animated.Value(1)).current;

  if (!onPress) return content;
  return (
    <Animated.View style={{ transform: [{ scale }] }}>
      <Pressable
        onPress={onPress}
        onPressIn={() =>
          Animated.spring(scale, {
            toValue: 0.985,
            tension: 200,
            friction: 20,
            useNativeDriver: true,
          }).start()
        }
        onPressOut={() =>
          Animated.spring(scale, {
            toValue: 1,
            tension: 200,
            friction: 18,
            useNativeDriver: true,
          }).start()
        }
        style={({ pressed }) => pressed && styles.rowPressed}
      >
        {content}
      </Pressable>
    </Animated.View>
  );
}

export function SectionHeader({
  title,
  subtitle,
  right,
}: {
  title: string;
  subtitle?: string;
  right?: ReactNode;
}) {
  return (
    <View style={styles.sectionHeader}>
      <View style={styles.flex}>
        <Text style={styles.sectionTitle}>{title}</Text>
        {subtitle ? <Text style={styles.sectionSubtitle}>{subtitle}</Text> : null}
      </View>
      {right}
    </View>
  );
}

export function Button({
  label,
  onPress,
  variant = "primary",
  disabled = false,
  loading = false,
  compact = false,
}: {
  label: string;
  onPress: () => void;
  variant?: "primary" | "secondary" | "ghost";
  disabled?: boolean;
  loading?: boolean;
  compact?: boolean;
}) {
  const scale = useRef(new Animated.Value(1)).current;
  const isDisabled = disabled || loading;

  return (
    <Animated.View style={{ transform: [{ scale }] }}>
      <Pressable
        onPress={onPress}
        disabled={isDisabled}
        onPressIn={() => {
          if (isDisabled) return;
          Animated.spring(scale, {
            toValue: 0.97,
            tension: 220,
            friction: 20,
            useNativeDriver: true,
          }).start();
        }}
        onPressOut={() => {
          Animated.spring(scale, {
            toValue: 1,
            tension: 200,
            friction: 16,
            useNativeDriver: true,
          }).start();
        }}
        style={({ pressed }) => [
          styles.btnBase,
          compact && styles.btnCompact,
          variant === "primary" && styles.btnPrimary,
          variant === "secondary" && styles.btnSecondary,
          variant === "ghost" && styles.btnGhost,
          pressed && !isDisabled && styles.btnPressed,
          loading && styles.btnLoading,
          !loading && disabled && styles.btnDisabled,
        ]}
      >
        {loading ? (
          <ActivityIndicator size="small" color={variant === "primary" ? BW.invertedFg : BW.fg} />
        ) : null}
        <Text
          style={[
            styles.btnText,
            compact && styles.btnTextCompact,
            variant === "primary" ? styles.btnTextPrimary : styles.btnTextSecondary,
          ]}
        >
          {label}
        </Text>
      </Pressable>
    </Animated.View>
  );
}

export function SegmentedControl<T extends string>({
  options,
  value,
  onChange,
  scrollable = false,
}: {
  options: readonly { value: T; label: string }[];
  value: T;
  onChange: (val: T) => void;
  scrollable?: boolean;
}) {
  const [trackWidth, setTrackWidth] = useState(0);
  const translateX = useRef(new Animated.Value(0)).current;
  const activeIndex = Math.max(
    0,
    options.findIndex((o) => o.value === value),
  );
  const innerWidth = Math.max(0, trackWidth - 6);
  const itemWidth = options.length > 0 ? innerWidth / options.length : 0;

  useEffect(() => {
    if (scrollable || itemWidth <= 0) return;
    Animated.spring(translateX, {
      toValue: activeIndex * itemWidth,
      tension: 150,
      friction: 18,
      useNativeDriver: true,
    }).start();
  }, [activeIndex, itemWidth, scrollable, translateX]);

  if (scrollable) {
    return (
      <View style={styles.segmentScrollWrap}>
        <ScrollView
          horizontal
          showsHorizontalScrollIndicator={false}
          contentContainerStyle={styles.segmentScrollContent}
        >
          {options.map((opt) => {
            const active = opt.value === value;
            return (
              <Pressable
                key={opt.value}
                onPress={() => onChange(opt.value)}
                style={[styles.segmentScrollItem, active && styles.segmentScrollItemActive]}
              >
                <Text
                  numberOfLines={1}
                  style={[styles.segmentText, active && styles.segmentTextActive]}
                >
                  {opt.label}
                </Text>
              </Pressable>
            );
          })}
        </ScrollView>
      </View>
    );
  }

  return (
    <View style={styles.segmentTrack} onLayout={(e) => setTrackWidth(e.nativeEvent.layout.width)}>
      {itemWidth > 0 ? (
        <Animated.View
          style={[styles.segmentIndicator, { width: itemWidth, transform: [{ translateX }] }]}
        />
      ) : null}
      {options.map((opt) => {
        const active = opt.value === value;
        return (
          <Pressable key={opt.value} onPress={() => onChange(opt.value)} style={styles.segmentItem}>
            <Text
              numberOfLines={1}
              style={[styles.segmentText, active && styles.segmentTextActive]}
            >
              {opt.label}
            </Text>
          </Pressable>
        );
      })}
    </View>
  );
}

export function Input({
  label,
  mono = false,
  secureTextEntry,
  ...props
}: TextInputProps & {
  label?: string;
  mono?: boolean;
}) {
  const [focused, setFocused] = useState(false);
  const [revealed, setRevealed] = useState(false);
  const isSecret = Boolean(secureTextEntry);

  return (
    <View style={styles.inputWrap}>
      {label ? <Text style={styles.inputLabel}>{label}</Text> : null}
      <View
        style={[
          styles.inputBox,
          focused && styles.inputBoxFocused,
          props.multiline && styles.inputBoxMultiline,
        ]}
      >
        <TextInput
          placeholderTextColor={BW.fgSubtle}
          autoCapitalize="none"
          autoCorrect={false}
          {...props}
          secureTextEntry={isSecret && !revealed}
          onFocus={(e) => {
            setFocused(true);
            props.onFocus?.(e);
          }}
          onBlur={(e) => {
            setFocused(false);
            props.onBlur?.(e);
          }}
          style={[
            styles.inputField,
            mono && styles.monoText,
            props.multiline && styles.inputMultiline,
            props.style,
          ]}
        />
        {isSecret ? (
          <Pressable onPress={() => setRevealed((v) => !v)} hitSlop={8} style={styles.revealBtn}>
            <Text style={styles.revealText}>{revealed ? "Hide" : "Show"}</Text>
          </Pressable>
        ) : null}
      </View>
    </View>
  );
}

export function Badge({
  label,
  inverted = false,
}: {
  label: string;
  inverted?: boolean;
}) {
  return (
    <View style={[styles.badge, inverted && styles.badgeInverted]}>
      <Text style={[styles.badgeText, inverted && styles.badgeTextInverted]}>{label}</Text>
    </View>
  );
}

export function Row({
  label,
  value,
  mono = false,
}: {
  label: string;
  value: string;
  mono?: boolean;
}) {
  return (
    <View style={styles.kvRow}>
      <Text style={styles.kvLabel}>{label}</Text>
      <Text style={[styles.kvValue, mono && styles.monoText]} numberOfLines={1}>
        {value}
      </Text>
    </View>
  );
}

export function Divider() {
  return <View style={styles.divider} />;
}

export function SwitchRow({
  label,
  description,
  value,
  onValueChange,
}: {
  label: string;
  description?: string;
  value: boolean;
  onValueChange: (val: boolean) => void;
}) {
  return (
    <View style={styles.switchRow}>
      <View style={styles.flex}>
        <Text style={styles.switchLabel}>{label}</Text>
        {description ? <Text style={styles.switchDesc}>{description}</Text> : null}
      </View>
      <Switch
        value={value}
        onValueChange={onValueChange}
        trackColor={{ false: BW.borderStrong, true: BW.fg }}
        thumbColor={BW.surface}
      />
    </View>
  );
}

const styles = StyleSheet.create({
  flex: { flex: 1 },
  safeArea: { flex: 1, backgroundColor: BW.bg },
  navHeader: {
    height: 48,
    paddingHorizontal: 16,
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
  },
  navSide: { minWidth: 72, flexDirection: "row", alignItems: "center" },
  navRight: { justifyContent: "flex-end", flexShrink: 0 },
  navCenter: { flex: 1, alignItems: "center" },
  navTitle: { color: BW.fg, fontSize: 15, fontWeight: "600" },
  backBtn: { flexDirection: "row", alignItems: "center", gap: 3 },
  backArrow: { color: BW.fg, fontSize: 24, lineHeight: 24, marginTop: -2 },
  backLabel: { color: BW.fg, fontSize: 15, fontWeight: "500" },
  scrollContent: { paddingHorizontal: 20, paddingTop: 12, paddingBottom: 32, gap: 16 },
  fixedContent: { flex: 1, paddingHorizontal: 20, paddingTop: 12, paddingBottom: 20 },
  footer: {
    paddingHorizontal: 20,
    paddingTop: 10,
    paddingBottom: 14,
    backgroundColor: BW.bg,
    borderTopWidth: 1,
    borderTopColor: BW.border,
    gap: 10,
  },
  footerFlush: {
    backgroundColor: BW.surface,
  },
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
  sectionLabel: {
    color: BW.fgMuted,
    fontSize: 11.5,
    fontWeight: "600",
    letterSpacing: 0.6,
    textTransform: "uppercase",
    marginLeft: 4,
    marginBottom: -6,
  },
  listGroup: {
    backgroundColor: BW.surface,
    borderWidth: 1,
    borderColor: BW.border,
    borderRadius: 14,
    overflow: "hidden",
  },
  listRow: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    paddingHorizontal: 16,
    paddingVertical: 14,
    gap: 12,
  },
  listRowBorder: {
    borderBottomWidth: 1,
    borderBottomColor: BW.border,
  },
  rowPressed: { backgroundColor: BW.surfaceAlt },
  listRowLabel: { color: BW.fg, fontSize: 15, fontWeight: "500" },
  listRowSubtitle: { color: BW.fgMuted, fontSize: 12.5, marginTop: 2 },
  listRowRight: { flexDirection: "row", alignItems: "center", gap: 8, maxWidth: "55%" },
  listRowValue: { color: BW.fgMuted, fontSize: 13.5 },
  chevron: { color: BW.fgSubtle, fontSize: 20, lineHeight: 20, marginTop: -2 },
  sectionHeader: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    gap: 12,
  },
  sectionTitle: {
    color: BW.fg,
    fontSize: 20,
    fontWeight: "700",
    letterSpacing: -0.4,
  },
  sectionSubtitle: {
    color: BW.fgMuted,
    fontSize: 13.5,
    marginTop: 3,
    lineHeight: 19,
  },
  btnBase: {
    height: 48,
    borderRadius: 12,
    paddingHorizontal: 18,
    flexDirection: "row",
    gap: 8,
    alignItems: "center",
    justifyContent: "center",
    borderWidth: 1,
  },
  btnCompact: {
    height: 36,
    paddingHorizontal: 12,
    borderRadius: 9,
  },
  btnPrimary: {
    backgroundColor: BW.invertedBg,
    borderColor: BW.invertedBg,
  },
  btnSecondary: {
    backgroundColor: BW.surface,
    borderColor: BW.borderStrong,
  },
  btnGhost: {
    backgroundColor: "transparent",
    borderColor: "transparent",
    height: 40,
  },
  btnPressed: { opacity: 0.72 },
  btnLoading: { opacity: 0.75 },
  btnDisabled: { opacity: 0.35 },
  btnText: { fontSize: 15, fontWeight: "600" },
  btnTextCompact: { fontSize: 13 },
  btnTextPrimary: { color: BW.invertedFg },
  btnTextSecondary: { color: BW.fg },
  segmentTrack: {
    position: "relative",
    flexDirection: "row",
    backgroundColor: BW.surfaceAlt,
    borderRadius: 10,
    padding: 3,
  },
  segmentIndicator: {
    position: "absolute",
    top: 3,
    bottom: 3,
    left: 3,
    borderRadius: 8,
    backgroundColor: BW.surface,
    shadowColor: "#000",
    shadowOpacity: 0.06,
    shadowRadius: 4,
    shadowOffset: { width: 0, height: 1 },
  },
  segmentItem: {
    flex: 1,
    paddingVertical: 8,
    borderRadius: 8,
    alignItems: "center",
    zIndex: 1,
  },
  segmentScrollWrap: {
    backgroundColor: BW.surfaceAlt,
    borderRadius: 10,
  },
  segmentScrollContent: {
    padding: 3,
    gap: 4,
    flexDirection: "row",
    alignItems: "center",
  },
  segmentScrollItem: {
    paddingHorizontal: 14,
    paddingVertical: 8,
    borderRadius: 8,
    alignItems: "center",
    justifyContent: "center",
  },
  segmentScrollItemActive: {
    backgroundColor: BW.surface,
    shadowColor: "#000",
    shadowOpacity: 0.06,
    shadowRadius: 4,
    shadowOffset: { width: 0, height: 1 },
  },
  segmentText: { color: BW.fgMuted, fontSize: 13, fontWeight: "600" },
  segmentTextActive: { color: BW.fg },
  inputWrap: { gap: 6 },
  inputLabel: { color: BW.fgMuted, fontSize: 12.5, fontWeight: "500" },
  inputBox: {
    flexDirection: "row",
    alignItems: "center",
    backgroundColor: BW.surfaceAlt,
    borderWidth: 1,
    borderColor: "transparent",
    borderRadius: 10,
    paddingHorizontal: 12,
  },
  inputBoxFocused: {
    backgroundColor: BW.surface,
    borderColor: BW.fg,
  },
  inputBoxMultiline: { alignItems: "flex-start", paddingVertical: 8 },
  inputField: {
    flex: 1,
    color: BW.fg,
    paddingVertical: 11,
    fontSize: 15,
  },
  inputMultiline: { minHeight: 88, textAlignVertical: "top", paddingVertical: 4 },
  revealBtn: { paddingLeft: 10, paddingVertical: 6 },
  revealText: { color: BW.fgMuted, fontSize: 12.5, fontWeight: "600" },
  monoText: { fontFamily: MONO_FONT, fontSize: 13 },
  badge: {
    borderWidth: 1,
    borderColor: BW.borderStrong,
    backgroundColor: BW.surfaceAlt,
    paddingHorizontal: 9,
    paddingVertical: 4,
    borderRadius: 999,
    alignSelf: "flex-start",
  },
  badgeInverted: {
    backgroundColor: BW.invertedBg,
    borderColor: BW.invertedBg,
  },
  badgeText: { color: BW.fg, fontSize: 11, fontWeight: "600", letterSpacing: 0.3 },
  badgeTextInverted: { color: BW.invertedFg },
  kvRow: {
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "center",
    gap: 12,
    paddingVertical: 2,
  },
  kvLabel: { color: BW.fgMuted, fontSize: 13.5 },
  kvValue: { color: BW.fg, fontSize: 13.5, maxWidth: "60%", textAlign: "right", fontWeight: "500" },
  divider: { height: 1, backgroundColor: BW.border },
  switchRow: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    gap: 12,
  },
  switchLabel: { color: BW.fg, fontSize: 15, fontWeight: "500" },
  switchDesc: { color: BW.fgMuted, fontSize: 12.5, marginTop: 2 },
});
