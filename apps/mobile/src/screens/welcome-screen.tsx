import { zodResolver } from "@hookform/resolvers/zod";
import { useRouter } from "expo-router";
import { useEffect, useState } from "react";
import { Controller, useForm } from "react-hook-form";
import { Pressable, StyleSheet, Text, View } from "react-native";
import { HudCard } from "../components/hud";
import { FadeSlideIn, SpringScale, animateLayout } from "../components/motion";
import { Screen } from "../components/primitives";
import { Button, Input } from "../components/ui";
import { type ServerUrlValues, serverUrlSchema } from "../schemas/app-form-schemas";
import { useAuthStore } from "../state/auth-store";
import { MONO_FONT, useThemePalette, useThemedStyles } from "../theme/bw";
import { getModuleAccent } from "../theme/module-accents";
import type { ThemePalette } from "../theme/themes";

const VALUE_SLIDES = [
  {
    title: "Offline-First Personal OS",
    body: "Tasks, habits, finance, notes, and calendar write to local SQLite first and sync when you are online.",
  },
  {
    title: "Zero-Knowledge Vault & Focus",
    body: "Client-side Argon2id + AES-256-GCM encryption with distraction-free focus timers and safety-whitelisted blocking.",
  },
  {
    title: "Remote Mac & Guided Steppers",
    body: "Control coding agents on your Mac and get interactive step-by-step setup guides as you explore each module.",
  },
] as const;

export function WelcomeScreen() {
  const palette = useThemePalette();
  const todayAccent = getModuleAccent("today", palette.isDark).fg;
  const styles = useThemedStyles(createStyles);
  const {
    serverUrl,
    serverReachable,
    ownerExists,
    loading,
    apiError,
    setServerUrl,
    checkConnection,
  } = useAuthStore();
  const router = useRouter();
  const [editingServer, setEditingServer] = useState(false);
  const [slideIndex, setSlideIndex] = useState(0);
  const activeSlide = VALUE_SLIDES[slideIndex] ?? VALUE_SLIDES[0];

  const {
    control,
    handleSubmit,
    formState: { errors },
  } = useForm<ServerUrlValues>({
    resolver: zodResolver(serverUrlSchema),
    defaultValues: { serverUrl },
    mode: "onChange",
  });

  useEffect(() => {
    void checkConnection();
  }, [checkConnection]);

  async function onVerifyServer(values: ServerUrlValues) {
    setServerUrl(values.serverUrl);
    await checkConnection();
  }

  return (
    <Screen
      scroll={false}
      contentStyle={styles.container}
      footer={
        <View style={styles.footerStack}>
          {ownerExists ? (
            <>
              <Button label="Sign In" variant="accent" onPress={() => router.push("/sign-in")} />
              <Text style={styles.ownerHint}>An owner account already exists on this server.</Text>
            </>
          ) : (
            <>
              <Button
                label="Get Started"
                variant="accent"
                onPress={() => router.push("/setup/owner")}
              />
              <Button label="Sign In" variant="secondary" onPress={() => router.push("/sign-in")} />
            </>
          )}
        </View>
      }
    >
      <View style={styles.centerBlock}>
        <SpringScale>
          <View style={styles.logoBox}>
            <Text style={styles.logoText}>S</Text>
          </View>
        </SpringScale>
        <FadeSlideIn delay={60} offsetY={10}>
          <Text style={styles.title}>Spine</Text>
        </FadeSlideIn>
        <FadeSlideIn delay={110} offsetY={10}>
          <Text style={styles.subtitle}>
            Your private, offline-first personal operating system. Built for clarity, control, and
            zero-knowledge security.
          </Text>
        </FadeSlideIn>

        <Pressable
          onPress={() => {
            animateLayout();
            setSlideIndex((idx) => (idx + 1) % VALUE_SLIDES.length);
          }}
          style={styles.slideCard}
        >
          <Text style={styles.slideTitle}>{activeSlide.title}</Text>
          <Text style={styles.slideBody}>{activeSlide.body}</Text>
          <View style={styles.slideDots}>
            {VALUE_SLIDES.map((s, idx) => (
              <View
                key={s.title}
                style={[styles.slideDot, idx === slideIndex && styles.slideDotActive]}
              />
            ))}
          </View>
        </Pressable>

        <Pressable
          onPress={() => {
            animateLayout();
            setEditingServer((v) => !v);
          }}
          style={styles.serverPill}
        >
          <View style={[styles.dot, serverReachable && styles.dotActive]} />
          <Text style={styles.serverPillText} numberOfLines={1}>
            {serverUrl}
          </Text>
          <Text style={styles.serverEdit}>{editingServer ? "Done" : "Edit"}</Text>
        </Pressable>

        {apiError ? (
          <View style={styles.errorBanner}>
            <Text style={styles.errorBannerText}>{apiError}</Text>
          </View>
        ) : null}

        {editingServer ? (
          <HudCard accent={todayAccent} style={styles.serverCard}>
            <Controller
              control={control}
              name="serverUrl"
              render={({ field }) => (
                <Input
                  label="Server Address"
                  value={field.value}
                  onChangeText={(val) => {
                    field.onChange(val);
                    setServerUrl(val);
                  }}
                  onBlur={field.onBlur}
                  placeholder="http://127.0.0.1:3000"
                  mono
                  error={errors.serverUrl?.message}
                />
              )}
            />
            <Button
              label={loading ? "Checking..." : serverReachable ? "Connected" : "Verify Connection"}
              variant="secondary"
              size="sm"
              loading={loading}
              onPress={() => void handleSubmit(onVerifyServer)()}
            />
          </HudCard>
        ) : null}
      </View>
    </Screen>
  );
}

const createStyles = (palette: ThemePalette) =>
  StyleSheet.create({
    container: { justifyContent: "center" },
    centerBlock: { alignItems: "center", gap: 14, paddingHorizontal: 8 },
    logoBox: {
      width: 64,
      height: 64,
      borderRadius: 18,
      backgroundColor: palette.invertedBg,
      alignItems: "center",
      justifyContent: "center",
      marginBottom: 4,
    },
    logoText: { color: palette.invertedFg, fontSize: 28, fontWeight: "800" },
    title: { color: palette.fg, fontSize: 34, fontWeight: "700", letterSpacing: -0.8 },
    subtitle: {
      color: palette.fgMuted,
      fontSize: 15,
      lineHeight: 22,
      textAlign: "center",
      maxWidth: 300,
    },
    slideCard: {
      width: "100%",
      backgroundColor: palette.surface,
      borderWidth: 1,
      borderColor: palette.border,
      borderRadius: 14,
      padding: 14,
      gap: 6,
      marginTop: 4,
    },
    slideTitle: {
      color: palette.fg,
      fontSize: 14,
      fontWeight: "600",
      textAlign: "center",
    },
    slideBody: {
      color: palette.fgMuted,
      fontSize: 13,
      lineHeight: 18,
      textAlign: "center",
    },
    slideDots: {
      flexDirection: "row",
      justifyContent: "center",
      gap: 6,
      marginTop: 4,
    },
    slideDot: {
      width: 6,
      height: 6,
      borderRadius: 3,
      backgroundColor: palette.border,
    },
    slideDotActive: {
      width: 16,
      backgroundColor: palette.accent,
    },
    serverPill: {
      marginTop: 12,
      flexDirection: "row",
      alignItems: "center",
      gap: 8,
      backgroundColor: palette.surface,
      borderWidth: 1,
      borderColor: palette.border,
      borderRadius: 999,
      paddingHorizontal: 14,
      paddingVertical: 8,
      maxWidth: "100%",
    },
    dot: { width: 7, height: 7, borderRadius: 999, backgroundColor: palette.danger },
    dotActive: { backgroundColor: palette.fg },
    serverPillText: { color: palette.fgMuted, fontFamily: MONO_FONT, fontSize: 12, maxWidth: 200 },
    serverEdit: { color: palette.fg, fontSize: 12, fontWeight: "600" },
    serverCard: { width: "100%", marginTop: 4 },
    errorBanner: {
      maxWidth: 320,
      backgroundColor: palette.dangerSurface,
      borderWidth: 1,
      borderColor: palette.danger,
      borderRadius: 10,
      paddingHorizontal: 12,
      paddingVertical: 10,
    },
    errorBannerText: { color: palette.danger, fontSize: 12.5, fontWeight: "500", lineHeight: 17 },
    footerStack: { gap: 10 },
    ownerHint: {
      color: palette.fgMuted,
      fontSize: 12.5,
      textAlign: "center",
    },
  });
