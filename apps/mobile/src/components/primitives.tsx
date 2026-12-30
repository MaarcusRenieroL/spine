import { usePathname } from "expo-router";
import { type ReactNode, useEffect, useRef, useState } from "react";
import {
  ActivityIndicator,
  Animated,
  KeyboardAvoidingView,
  Platform,
  Pressable,
  RefreshControl,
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
import { useAuthStore } from "../state/auth-store";
import { MONO_FONT, useThemePalette, useThemedStyles } from "../theme/bw";
import type { ThemePalette } from "../theme/themes";
import { BOTTOM_DOCK_CLEARANCE, shouldShowBottomDock } from "./bottom-tab-bar";

export function NavHeader({
  title,
  onBack,
  right,
}: {
  title?: string;
  onBack?: () => void;
  right?: ReactNode;
}) {
  const styles = useThemedStyles(createStyles);
  const palette = useThemePalette();
  return (
    <View style={[styles.navHeader, { borderBottomColor: palette.border }]}>
      <View style={styles.navSide}>
        {onBack ? (
          <Pressable onPress={onBack} hitSlop={10} style={styles.backBtn}>
            <Text style={[styles.backArrow, { color: palette.fg }]}>‹</Text>
            <Text style={[styles.backLabel, { color: palette.fg }]}>Back</Text>
          </Pressable>
        ) : null}
      </View>
      <View style={styles.navCenter}>
        {title ? (
          <Text style={[styles.navTitle, { color: palette.fg }]} numberOfLines={1}>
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
  refreshing = false,
  onRefresh,
  contentStyle,
}: {
  children: ReactNode;
  header?: ReactNode;
  footer?: ReactNode;
  footerFlush?: boolean;
  scroll?: boolean;
  refreshing?: boolean;
  onRefresh?: () => void | Promise<void>;
  contentStyle?: ViewStyle;
}) {
  const styles = useThemedStyles(createStyles);
  const palette = useThemePalette();
  const pathname = usePathname();
  const hasGlobalHeader =
    useAuthStore((s) => Boolean(s.user && s.tokens && !s.locked && s.onboardingStep === null)) &&
    shouldShowBottomDock(pathname);
  const inner = scroll ? (
    <ScrollView
      contentContainerStyle={[
        styles.scrollContent,
        hasGlobalHeader && { paddingBottom: BOTTOM_DOCK_CLEARANCE },
        contentStyle,
      ]}
      keyboardShouldPersistTaps="handled"
      showsVerticalScrollIndicator={false}
      refreshControl={
        onRefresh ? (
          <RefreshControl
            refreshing={refreshing}
            onRefresh={() => void onRefresh()}
            tintColor={palette.fg}
          />
        ) : undefined
      }
    >
      {children}
    </ScrollView>
  ) : (
    <View style={[styles.fixedContent, contentStyle]}>{children}</View>
  );

  return (
    <SafeAreaView
      style={[styles.safeArea, { backgroundColor: palette.bg }]}
      edges={hasGlobalHeader ? ["left", "right", "bottom"] : ["top", "left", "right", "bottom"]}
    >
      {header}
      <KeyboardAvoidingView
        style={styles.flex}
        behavior={Platform.OS === "ios" ? "padding" : undefined}
      >
        {inner}
        {footer ? (
          <View
            style={
              footerFlush
                ? [styles.footerFlush, { backgroundColor: palette.surface }]
                : [styles.footer, { backgroundColor: palette.bg, borderTopColor: palette.border }]
            }
          >
            {footer}
          </View>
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
  const styles = useThemedStyles(createStyles);
  const palette = useThemePalette();
  const insets = useSafeAreaInsets();
  return (
    <View
      style={[
        styles.safeArea,
        { backgroundColor: palette.bg, paddingTop: insets.top, paddingBottom: insets.bottom },
        style,
      ]}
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
  const styles = useThemedStyles(createStyles);
  return <View style={[styles.card, style]}>{children}</View>;
}

export function SectionLabel({ label }: { label: string }) {
  const styles = useThemedStyles(createStyles);
  const palette = useThemePalette();
  return (
    <View style={styles.sectionLabelRow}>
      <View style={[styles.sectionLabelDot, { backgroundColor: palette.accent }]} />
      <Text style={[styles.sectionLabel, { color: palette.fgMuted }]}>{label}</Text>
    </View>
  );
}

export function ListGroup({ children }: { children: ReactNode }) {
  const styles = useThemedStyles(createStyles);
  const palette = useThemePalette();
  return (
    <View
      style={[
        styles.listGroup,
        {
          backgroundColor: palette.surface,
          borderColor: palette.border,
          borderTopColor: palette.isDark ? "rgba(255,255,255,0.08)" : palette.border,
        },
      ]}
    >
      {children}
    </View>
  );
}

export function ListRow({
  label,
  subtitle,
  value,
  onPress,
  chevron = false,
  isLast = false,
  left,
  right,
  mono = false,
}: {
  label: string;
  subtitle?: string;
  value?: string;
  onPress?: () => void;
  chevron?: boolean;
  isLast?: boolean;
  left?: ReactNode;
  right?: ReactNode;
  mono?: boolean;
}) {
  const styles = useThemedStyles(createStyles);
  const palette = useThemePalette();
  const content = (
    <View
      style={[
        styles.listRow,
        !isLast && { borderBottomWidth: 1, borderBottomColor: palette.border },
      ]}
    >
      {left ? <View style={styles.listRowLeft}>{left}</View> : null}
      <View style={styles.flex}>
        <Text style={[styles.listRowLabel, { color: palette.fg }]} numberOfLines={1}>
          {label}
        </Text>
        {subtitle ? (
          <Text style={[styles.listRowSubtitle, { color: palette.fgMuted }]}>{subtitle}</Text>
        ) : null}
      </View>
      <View style={styles.listRowRight}>
        {value ? (
          <Text
            style={[styles.listRowValue, { color: palette.fgMuted }, mono && styles.monoText]}
            numberOfLines={1}
          >
            {value}
          </Text>
        ) : null}
        {right}
        {chevron ? <Text style={[styles.chevron, { color: palette.fgSubtle }]}>›</Text> : null}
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
  const styles = useThemedStyles(createStyles);
  const palette = useThemePalette();
  return (
    <View style={styles.sectionHeader}>
      <View style={styles.flex}>
        <Text style={[styles.sectionTitle, { color: palette.fg }]}>{title}</Text>
        {subtitle ? (
          <Text style={[styles.sectionSubtitle, { color: palette.fgMuted }]}>{subtitle}</Text>
        ) : null}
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
  const styles = useThemedStyles(createStyles);
  const palette = useThemePalette();
  const scale = useRef(new Animated.Value(1)).current;
  const isDisabled = disabled || loading;

  const variantStyle =
    variant === "primary"
      ? { backgroundColor: palette.invertedBg, borderColor: palette.invertedBg }
      : variant === "secondary"
        ? { backgroundColor: palette.card, borderColor: palette.borderStrong }
        : undefined;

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
          variant === "ghost" && styles.btnGhost,
          variantStyle,
          pressed && !isDisabled && styles.btnPressed,
          loading && styles.btnLoading,
          !loading && disabled && styles.btnDisabled,
        ]}
      >
        {loading ? (
          <ActivityIndicator
            size="small"
            color={variant === "primary" ? palette.invertedFg : palette.fg}
          />
        ) : null}
        <Text
          style={[
            styles.btnText,
            compact && styles.btnTextCompact,
            { color: variant === "primary" ? palette.invertedFg : palette.fg },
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
  const styles = useThemedStyles(createStyles);
  const palette = useThemePalette();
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
      <View
        style={[
          styles.segmentScrollWrap,
          { backgroundColor: palette.elevated, borderColor: palette.border },
        ]}
      >
        <ScrollView
          horizontal
          showsHorizontalScrollIndicator={false}
          showsVerticalScrollIndicator={false}
          overScrollMode="never"
          contentContainerStyle={styles.segmentScrollContent}
        >
          {options.map((opt) => {
            const active = opt.value === value;
            return (
              <Pressable
                key={opt.value}
                onPress={() => onChange(opt.value)}
                style={[styles.segmentScrollItem, active && { backgroundColor: palette.card }]}
              >
                <Text
                  numberOfLines={1}
                  style={[styles.segmentText, { color: active ? palette.fg : palette.fgMuted }]}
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
    <View
      style={[
        styles.segmentTrack,
        { backgroundColor: palette.elevated, borderColor: palette.border },
      ]}
      onLayout={(e) => setTrackWidth(e.nativeEvent.layout.width)}
    >
      {itemWidth > 0 ? (
        <Animated.View
          style={[
            styles.segmentIndicator,
            { backgroundColor: palette.card, width: itemWidth, transform: [{ translateX }] },
          ]}
        />
      ) : null}
      {options.map((opt) => {
        const active = opt.value === value;
        return (
          <Pressable key={opt.value} onPress={() => onChange(opt.value)} style={styles.segmentItem}>
            <Text
              numberOfLines={1}
              style={[styles.segmentText, { color: active ? palette.fg : palette.fgMuted }]}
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
  const styles = useThemedStyles(createStyles);
  const palette = useThemePalette();
  const [focused, setFocused] = useState(false);
  const [revealed, setRevealed] = useState(false);
  const isSecret = Boolean(secureTextEntry);

  return (
    <View style={styles.inputWrap}>
      {label ? <Text style={[styles.inputLabel, { color: palette.fgMuted }]}>{label}</Text> : null}
      <View
        style={[
          styles.inputBox,
          { backgroundColor: palette.elevated, borderColor: palette.border },
          focused && { backgroundColor: palette.card, borderColor: palette.fg },
          props.multiline && styles.inputBoxMultiline,
        ]}
      >
        <TextInput
          placeholderTextColor={palette.fgSubtle}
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
            { color: palette.fg },
            mono && styles.monoText,
            props.multiline && styles.inputMultiline,
            props.style,
          ]}
        />
        {isSecret ? (
          <Pressable onPress={() => setRevealed((v) => !v)} hitSlop={8} style={styles.revealBtn}>
            <Text style={[styles.revealText, { color: palette.fgMuted }]}>
              {revealed ? "Hide" : "Show"}
            </Text>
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
  const styles = useThemedStyles(createStyles);
  const palette = useThemePalette();
  return (
    <View
      style={[
        styles.badge,
        {
          borderColor: inverted ? palette.invertedBg : palette.borderStrong,
          backgroundColor: inverted ? palette.invertedBg : palette.elevated,
        },
      ]}
    >
      <Text style={[styles.badgeText, { color: inverted ? palette.invertedFg : palette.fg }]}>
        {label}
      </Text>
    </View>
  );
}

export function Row({
  label,
  value,
  mono = false,
  truncateValue = true,
}: {
  label: string;
  value: string;
  mono?: boolean;
  truncateValue?: boolean;
}) {
  const styles = useThemedStyles(createStyles);
  const palette = useThemePalette();
  return (
    <View style={styles.kvRow}>
      <Text style={[styles.kvLabel, { color: palette.fgMuted }]}>{label}</Text>
      <Text
        style={[
          styles.kvValue,
          { color: palette.fg },
          mono && styles.monoText,
          !truncateValue && { maxWidth: undefined, flexShrink: 1, flexWrap: "wrap" as const },
        ]}
        numberOfLines={truncateValue ? 1 : 0}
      >
        {value}
      </Text>
    </View>
  );
}

export function Divider() {
  const styles = useThemedStyles(createStyles);
  const palette = useThemePalette();
  return <View style={[styles.divider, { backgroundColor: palette.border }]} />;
}

export function SwitchRow({
  label,
  description,
  value,
  onValueChange,
  bordered = false,
  disabled = false,
}: {
  label: string;
  description?: string;
  value: boolean;
  onValueChange: (val: boolean) => void;
  bordered?: boolean;
  disabled?: boolean;
}) {
  const styles = useThemedStyles(createStyles);
  const palette = useThemePalette();
  return (
    <View
      style={[styles.switchRow, bordered && { borderTopWidth: 1, borderTopColor: palette.border }]}
    >
      <View style={styles.flex}>
        <Text style={[styles.switchLabel, { color: palette.fg }]}>{label}</Text>
        {description ? (
          <Text style={[styles.switchDesc, { color: palette.fgMuted }]}>{description}</Text>
        ) : null}
      </View>
      <Switch
        value={value}
        onValueChange={onValueChange}
        disabled={disabled}
        trackColor={{ false: palette.borderStrong, true: palette.fg }}
        thumbColor={palette.card}
      />
    </View>
  );
}

const createStyles = (palette: ThemePalette) =>
  StyleSheet.create({
    flex: { flex: 1 },
    safeArea: { flex: 1, backgroundColor: palette.bg },
    navHeader: {
      minHeight: 52,
      paddingHorizontal: 16,
      flexDirection: "row",
      alignItems: "center",
      justifyContent: "space-between",
      borderBottomWidth: StyleSheet.hairlineWidth,
      borderBottomColor: palette.border,
    },
    navSide: { minWidth: 64, flexDirection: "row", alignItems: "center" },
    navRight: { justifyContent: "flex-end", flexShrink: 0 },
    navCenter: { flex: 1, alignItems: "center", paddingHorizontal: 8 },
    navTitle: { color: palette.fg, fontSize: 15.5, fontWeight: "700", letterSpacing: -0.2 },
    backBtn: { flexDirection: "row", alignItems: "center", gap: 3 },
    backArrow: { color: palette.fg, fontSize: 24, lineHeight: 24, marginTop: -2 },
    backLabel: { color: palette.fg, fontSize: 15, fontWeight: "500" },
    scrollContent: { paddingHorizontal: 20, paddingTop: 12, paddingBottom: 32, gap: 16 },
    fixedContent: { flex: 1, paddingHorizontal: 20, paddingTop: 12, paddingBottom: 20 },
    footer: {
      paddingHorizontal: 20,
      paddingTop: 10,
      paddingBottom: 14,
      backgroundColor: palette.bg,
      borderTopWidth: 1,
      borderTopColor: palette.border,
      gap: 10,
    },
    footerFlush: {
      backgroundColor: palette.surface,
    },
    card: {
      backgroundColor: palette.surface,
      borderWidth: 1,
      borderColor: palette.border,
      borderTopColor: palette.isDark ? "rgba(255,255,255,0.08)" : palette.border,
      borderRadius: 20,
      padding: 18,
      gap: 14,
      shadowColor: "#000000",
      shadowOpacity: palette.isDark ? 0.28 : 0.06,
      shadowRadius: 16,
      shadowOffset: { width: 0, height: 6 },
      elevation: 3,
    },
    sectionLabelRow: {
      flexDirection: "row",
      alignItems: "center",
      gap: 6,
      marginLeft: 4,
      marginTop: 4,
    },
    sectionLabelDot: {
      width: 5,
      height: 5,
      borderRadius: 2.5,
    },
    sectionLabel: {
      color: palette.fgMuted,
      fontSize: 11,
      fontWeight: "700",
      letterSpacing: 0.8,
      textTransform: "uppercase",
    },
    listGroup: {
      backgroundColor: palette.surface,
      borderWidth: 1,
      borderColor: palette.border,
      borderRadius: 20,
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
      borderBottomColor: palette.border,
    },
    rowPressed: { backgroundColor: palette.surfaceAlt },
    listRowLeft: {
      alignItems: "center",
      justifyContent: "center",
    },
    listRowLabel: { color: palette.fg, fontSize: 15, fontWeight: "500" },
    listRowSubtitle: { color: palette.fgMuted, fontSize: 12.5, marginTop: 2 },
    listRowRight: { flexDirection: "row", alignItems: "center", gap: 8, maxWidth: "55%" },
    listRowValue: { color: palette.fgMuted, fontSize: 13.5 },
    chevron: { color: palette.fgSubtle, fontSize: 20, lineHeight: 20, marginTop: -2 },
    sectionHeader: {
      flexDirection: "row",
      alignItems: "center",
      justifyContent: "space-between",
      gap: 12,
    },
    sectionTitle: {
      color: palette.fg,
      fontSize: 20,
      fontWeight: "700",
      letterSpacing: -0.4,
    },
    sectionSubtitle: {
      color: palette.fgMuted,
      fontSize: 13.5,
      marginTop: 3,
      lineHeight: 19,
    },
    btnBase: {
      height: 46,
      borderRadius: 14,
      paddingHorizontal: 18,
      flexDirection: "row",
      gap: 8,
      alignItems: "center",
      justifyContent: "center",
      borderWidth: 1,
    },
    btnCompact: {
      height: 36,
      paddingHorizontal: 13,
      borderRadius: 11,
    },
    btnPrimary: {
      backgroundColor: palette.invertedBg,
      borderColor: palette.invertedBg,
    },
    btnSecondary: {
      backgroundColor: palette.surface,
      borderColor: palette.borderStrong,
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
    btnTextPrimary: { color: palette.invertedFg },
    btnTextSecondary: { color: palette.fg },
    segmentTrack: {
      position: "relative",
      flexDirection: "row",
      backgroundColor: palette.bgSecondary,
      borderWidth: 1,
      borderColor: palette.border,
      borderRadius: 14,
      padding: 4,
    },
    segmentIndicator: {
      position: "absolute",
      top: 4,
      bottom: 4,
      left: 4,
      borderRadius: 10,
      backgroundColor: palette.elevated,
      borderWidth: 1,
      borderColor: palette.borderStrong,
      shadowColor: "#000",
      shadowOpacity: palette.isDark ? 0.25 : 0.08,
      shadowRadius: 6,
      shadowOffset: { width: 0, height: 2 },
    },
    segmentItem: {
      flex: 1,
      paddingVertical: 8,
      borderRadius: 8,
      alignItems: "center",
      zIndex: 1,
    },
    segmentScrollWrap: {
      backgroundColor: palette.surfaceAlt,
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
      backgroundColor: palette.surface,
      shadowColor: "#000",
      shadowOpacity: 0.06,
      shadowRadius: 4,
      shadowOffset: { width: 0, height: 1 },
    },
    segmentText: { color: palette.fgMuted, fontSize: 13, fontWeight: "600" },
    segmentTextActive: { color: palette.fg },
    inputWrap: { gap: 6 },
    inputLabel: { color: palette.fgMuted, fontSize: 12.5, fontWeight: "500" },
    inputBox: {
      flexDirection: "row",
      alignItems: "center",
      backgroundColor: palette.surfaceAlt,
      borderWidth: 1,
      borderColor: "transparent",
      borderRadius: 10,
      paddingHorizontal: 12,
    },
    inputBoxFocused: {
      backgroundColor: palette.surface,
      borderColor: palette.fg,
    },
    inputBoxMultiline: { alignItems: "flex-start", paddingVertical: 8 },
    inputField: {
      flex: 1,
      color: palette.fg,
      paddingVertical: 11,
      fontSize: 15,
    },
    inputMultiline: { minHeight: 88, textAlignVertical: "top", paddingVertical: 4 },
    revealBtn: { paddingLeft: 10, paddingVertical: 6 },
    revealText: { color: palette.fgMuted, fontSize: 12.5, fontWeight: "600" },
    monoText: { fontFamily: MONO_FONT, fontSize: 13 },
    badge: {
      borderWidth: 1,
      borderColor: palette.borderStrong,
      backgroundColor: palette.surfaceAlt,
      paddingHorizontal: 9,
      paddingVertical: 4,
      borderRadius: 999,
      alignSelf: "flex-start",
    },
    badgeInverted: {
      backgroundColor: palette.invertedBg,
      borderColor: palette.invertedBg,
    },
    badgeText: { color: palette.fg, fontSize: 11, fontWeight: "600", letterSpacing: 0.3 },
    badgeTextInverted: { color: palette.invertedFg },
    kvRow: {
      flexDirection: "row",
      justifyContent: "space-between",
      alignItems: "center",
      gap: 12,
      paddingVertical: 2,
    },
    kvLabel: { color: palette.fgMuted, fontSize: 13.5 },
    kvValue: {
      color: palette.fg,
      fontSize: 13.5,
      maxWidth: "60%",
      textAlign: "right",
      fontWeight: "500",
    },
    divider: { height: 1, backgroundColor: palette.border },
    switchRow: {
      flexDirection: "row",
      alignItems: "center",
      justifyContent: "space-between",
      gap: 12,
      minHeight: 48,
      paddingHorizontal: 4,
      paddingVertical: 10,
    },
    switchRowBordered: {
      backgroundColor: palette.surface,
      borderWidth: 1,
      borderColor: palette.border,
      borderRadius: 12,
      paddingHorizontal: 14,
      paddingVertical: 12,
    },
    switchLabel: { color: palette.fg, fontSize: 15, fontWeight: "500" },
    switchDesc: { color: palette.fgMuted, fontSize: 12.5, marginTop: 2 },
  });
