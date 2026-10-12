import { zodResolver } from "@hookform/resolvers/zod";
import { useRouter } from "expo-router";
import { useEffect } from "react";
import { Controller, useForm } from "react-hook-form";
import { Text as RNText, StyleSheet, View } from "react-native";
import { NavHeader, Screen } from "../components/primitives";
import { Button, Card, Input, Text } from "../components/ui";
import { type ChangePasswordValues, changePasswordSchema } from "../schemas/auth-schemas";
import { useAuthStore } from "../state/auth-store";
import { useThemedStyles } from "../theme/bw";
import type { ThemePalette } from "../theme/themes";

export function ChangePasswordScreen() {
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

      {apiError ? (
        <View style={styles.errorBanner}>
          <RNText style={styles.errorBannerText}>{apiError}</RNText>
        </View>
      ) : null}

      <Card>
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
            <Input
              label="New Password"
              value={value}
              onChangeText={onChange}
              onBlur={onBlur}
              placeholder="At least 8 chars, mixed case, number & symbol"
              secureTextEntry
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
      </Card>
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
