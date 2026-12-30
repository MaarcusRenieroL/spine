import { zodResolver } from "@hookform/resolvers/zod";
import { useRouter } from "expo-router";
import { useEffect } from "react";
import { Controller, useForm } from "react-hook-form";
import { StyleSheet, View } from "react-native";
import { HudCard } from "../components/hud";
import { NavHeader, Screen } from "../components/primitives";
import { Button, ErrorBanner, Input, PasswordStrengthInput, Text } from "../components/ui";
import { type ChangePasswordValues, changePasswordSchema } from "../schemas/auth-schemas";
import { useAuthStore } from "../state/auth-store";
import { useThemePalette, useThemedStyles } from "../theme/bw";
import { getModuleAccent } from "../theme/module-accents";
import type { ThemePalette } from "../theme/themes";

export function ChangePasswordScreen() {
  const palette = useThemePalette();
  const settingsAccent = getModuleAccent("settings", palette.isDark).fg;
  const styles = useThemedStyles(createStyles);
  const { loading, apiError, clearError, changePassword } = useAuthStore();
  const router = useRouter();

  const {
    control,
    handleSubmit,
    formState: { errors, isValid, touchedFields, isSubmitted },
  } = useForm<ChangePasswordValues>({
    resolver: zodResolver(changePasswordSchema),
    defaultValues: { currentPassword: "", newPassword: "", confirmPassword: "" },
    mode: "onTouched",
  });

  useEffect(() => {
    clearError();
  }, [clearError]);

  return (
    <Screen
      header={
        <NavHeader
          title="Change Password"
          onBack={() => {
            clearError();
            router.back();
          }}
        />
      }
      footer={
        <Button
          label={loading ? "Updating..." : "Update Password"}
          variant="accent"
          loading={loading}
          disabled={!isValid}
          onPress={handleSubmit(
            (vals) => void changePassword(vals.currentPassword, vals.newPassword),
          )}
        />
      }
    >
      <View style={styles.intro}>
        <Text variant="title">Update password</Text>
        <Text variant="muted">
          Enter your current password and choose a new strong password. Other active sessions will
          be signed out.
        </Text>
      </View>

      <ErrorBanner message={apiError} onDismiss={clearError} />

      <HudCard accent={settingsAccent}>
        <Controller
          control={control}
          name="currentPassword"
          render={({ field: { value, onChange, onBlur } }) => (
            <Input
              label="Current Password"
              value={value}
              onChangeText={onChange}
              onBlur={onBlur}
              placeholder="Enter current password"
              secureTextEntry
              error={
                touchedFields.currentPassword || isSubmitted
                  ? errors.currentPassword?.message
                  : undefined
              }
            />
          )}
        />
        <Controller
          control={control}
          name="newPassword"
          render={({ field: { value, onChange, onBlur } }) => (
            <PasswordStrengthInput
              label="New Password"
              value={value}
              onChangeText={onChange}
              onBlur={onBlur}
              placeholder="At least 8 chars, mixed case, number & symbol"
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
              placeholder="Repeat new password"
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
    intro: { gap: 4 },
    errorBanner: {
      backgroundColor: palette.dangerSurface,
      borderWidth: 1,
      borderColor: palette.danger,
      borderRadius: 10,
      padding: 12,
    },
    errorBannerText: { color: palette.danger, fontSize: 13, fontWeight: "500" },
  });
