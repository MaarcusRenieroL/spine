import { zodResolver } from "@hookform/resolvers/zod";
import { useRouter } from "expo-router";
import { Controller, useForm } from "react-hook-form";
import { Keyboard, Text as RNText, StyleSheet, View } from "react-native";
import { HudCard } from "../components/hud";
import { NavHeader, Screen } from "../components/primitives";
import { Button, Input, Text } from "../components/ui";
import { type SignInValues, signInSchema } from "../schemas/auth-schemas";
import { useAuthStore } from "../state/auth-store";
import { useThemePalette, useThemedStyles } from "../theme/bw";
import { getModuleAccent } from "../theme/module-accents";
import type { ThemePalette } from "../theme/themes";

export function SignInScreen() {
  const palette = useThemePalette();
  const todayAccent = getModuleAccent("today", palette.isDark).fg;
  const styles = useThemedStyles(createStyles);
  const { email: storedEmail, serverUrl, loading, apiError, signIn } = useAuthStore();
  const router = useRouter();

  const {
    control,
    handleSubmit,
    formState: { errors, isValid, touchedFields, isSubmitted },
  } = useForm<SignInValues>({
    resolver: zodResolver(signInSchema),
    defaultValues: {
      email: storedEmail,
      password: "",
    },
    mode: "onTouched",
  });

  return (
    <Screen
      header={<NavHeader onBack={() => router.back()} />}
      footer={
        <View style={styles.footerStack}>
          <Button
            label={loading ? "Signing In..." : "Sign In"}
            variant="accent"
            loading={loading}
            disabled={!isValid}
            onPress={handleSubmit((vals) => {
              Keyboard.dismiss();
              void signIn(vals.email, vals.password);
            })}
          />
          <Button
            label="Forgot Password?"
            variant="ghost"
            onPress={() => router.push("/forgot-password")}
          />
        </View>
      }
    >
      <View style={styles.intro}>
        <Text variant="title">Welcome back</Text>
        <Text variant="muted">Signing in to {serverUrl}</Text>
      </View>

      {apiError ? (
        <View style={styles.errorBanner}>
          <RNText style={styles.errorBannerText}>{apiError}</RNText>
        </View>
      ) : null}

      <HudCard accent={todayAccent}>
        <Controller
          control={control}
          name="email"
          render={({ field: { value, onChange, onBlur } }) => (
            <Input
              label="Email"
              value={value}
              onChangeText={onChange}
              onBlur={onBlur}
              keyboardType="email-address"
              placeholder="you@domain.com"
              error={touchedFields.email || isSubmitted ? errors.email?.message : undefined}
            />
          )}
        />
        <Controller
          control={control}
          name="password"
          render={({ field: { value, onChange, onBlur } }) => (
            <Input
              label="Account Password"
              value={value}
              onChangeText={onChange}
              onBlur={onBlur}
              placeholder="Enter your password"
              secureTextEntry
              error={touchedFields.password || isSubmitted ? errors.password?.message : undefined}
            />
          )}
        />
      </HudCard>
    </Screen>
  );
}

const createStyles = (palette: ThemePalette) =>
  StyleSheet.create({
    intro: { gap: 4, marginBottom: 4 },
    errorBanner: {
      backgroundColor: palette.dangerSurface,
      borderWidth: 1,
      borderColor: palette.danger,
      borderRadius: 10,
      padding: 12,
    },
    errorBannerText: { color: palette.danger, fontSize: 13, fontWeight: "500" },
    footerStack: { gap: 4 },
  });
