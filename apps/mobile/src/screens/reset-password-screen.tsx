import { zodResolver } from "@hookform/resolvers/zod";
import { useRouter } from "expo-router";
import { useState } from "react";
import { Controller, useForm } from "react-hook-form";
import { Text as RNText, StyleSheet, View } from "react-native";
import { HudCard } from "../components/hud";
import { SpringScale } from "../components/motion";
import { NavHeader, Screen } from "../components/primitives";
import { Button, Input, PasswordStrengthInput, Text } from "../components/ui";
import { type ResetPasswordValues, resetPasswordSchema } from "../schemas/auth-schemas";
import { useAuthStore } from "../state/auth-store";
import { useThemePalette, useThemedStyles } from "../theme/bw";
import { getModuleAccent } from "../theme/module-accents";
import type { ThemePalette } from "../theme/themes";

export function ResetPasswordScreen() {
  const palette = useThemePalette();
  const vaultAccent = getModuleAccent("vault", palette.isDark).fg;
  const styles = useThemedStyles(createStyles);
  const { resetEmail, loading, apiError, completePasswordReset, finishPasswordReset } =
    useAuthStore();
  const router = useRouter();
  const [completed, setCompleted] = useState(false);

  const {
    control,
    handleSubmit,
    formState: { errors, isValid, touchedFields, isSubmitted },
  } = useForm<ResetPasswordValues>({
    resolver: zodResolver(resetPasswordSchema),
    defaultValues: { newPassword: "", confirmPassword: "" },
    mode: "onTouched",
  });

  if (completed) {
    return (
      <Screen
        scroll={false}
        contentStyle={styles.successContainer}
        footer={
          <Button
            label="Back to Sign In"
            variant="accent"
            onPress={() => {
              finishPasswordReset();
              router.replace("/sign-in");
            }}
          />
        }
      >
        <View style={styles.successCenter}>
          <SpringScale initialScale={0.5}>
            <View style={styles.checkCircle}>
              <RNText style={styles.checkMark}>✓</RNText>
            </View>
          </SpringScale>
          <Text variant="title" style={styles.centerText}>
            Password updated
          </Text>
          <Text variant="muted" style={styles.centerSub}>
            Your account password for {resetEmail} has been reset. You can now sign in.
          </Text>
        </View>
      </Screen>
    );
  }

  return (
    <Screen
      header={
        <NavHeader
          title="New Password"
          onBack={() => router.back()}
          right={<Text style={styles.stepText}>Step 2 of 2</Text>}
        />
      }
      footer={
        <Button
          label={loading ? "Updating..." : "Update Password"}
          variant="accent"
          loading={loading}
          disabled={!isValid}
          onPress={handleSubmit(async (vals) => {
            const ok = await completePasswordReset(vals.newPassword);
            if (ok) setCompleted(true);
          })}
        />
      }
    >
      <View style={styles.intro}>
        <Text variant="title">Set new password</Text>
        <Text variant="muted">Choose a new password for {resetEmail}.</Text>
      </View>

      {apiError ? (
        <View style={styles.errorBanner}>
          <RNText style={styles.errorBannerText}>{apiError}</RNText>
        </View>
      ) : null}

      <HudCard accent={vaultAccent}>
        <Controller
          control={control}
          name="newPassword"
          render={({ field: { value, onChange, onBlur } }) => (
            <PasswordStrengthInput
              label="New Account Password"
              value={value}
              onChangeText={onChange}
              onBlur={onBlur}
              placeholder="Create a strong password"
              error={
                touchedFields.newPassword || isSubmitted ? errors.newPassword?.message : undefined
              }
            />
          )}
        />
        <Controller
          control={control}
          name="confirmPassword"
          render={({ field: { value, onChange, onBlur } }) => (
            <Input
              label="Confirm New Password"
              value={value}
              onChangeText={onChange}
              onBlur={onBlur}
              placeholder="Re-enter password"
              secureTextEntry
              error={
                touchedFields.confirmPassword || isSubmitted
                  ? errors.confirmPassword?.message
                  : undefined
              }
            />
          )}
        />
      </HudCard>
    </Screen>
  );
}

const createStyles = (palette: ThemePalette) =>
  StyleSheet.create({
    stepText: { color: palette.fgMuted, fontSize: 12.5, fontWeight: "500" },
    intro: { gap: 4 },
    errorBanner: {
      backgroundColor: palette.dangerSurface,
      borderWidth: 1,
      borderColor: palette.danger,
      borderRadius: 10,
      padding: 12,
    },
    errorBannerText: { color: palette.danger, fontSize: 13, fontWeight: "500" },
    successContainer: { justifyContent: "center" },
    successCenter: { alignItems: "center", gap: 12, paddingHorizontal: 16 },
    checkCircle: {
      width: 64,
      height: 64,
      borderRadius: 32,
      backgroundColor: palette.fg,
      alignItems: "center",
      justifyContent: "center",
      marginBottom: 4,
    },
    checkMark: { color: palette.invertedFg, fontSize: 28, fontWeight: "800" },
    centerText: { textAlign: "center" },
    centerSub: { textAlign: "center", maxWidth: 290 },
  });
