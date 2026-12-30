import { zodResolver } from "@hookform/resolvers/zod";
import { useRouter } from "expo-router";
import { useEffect, useState } from "react";
import { Controller, useForm } from "react-hook-form";
import { StyleSheet, View } from "react-native";
import { HudCard } from "../components/hud";
import { NavHeader, Screen, SegmentedControl } from "../components/primitives";
import { Button, ErrorBanner, Input, Text } from "../components/ui";
import {
  forgotPasswordBackupCodeSchema,
  forgotPasswordRecoveryKeySchema,
} from "../schemas/auth-schemas";
import { useAuthStore } from "../state/auth-store";
import { useThemePalette, useThemedStyles } from "../theme/bw";
import { getModuleAccent } from "../theme/module-accents";
import type { ThemePalette } from "../theme/themes";

export function ForgotPasswordScreen() {
  const palette = useThemePalette();
  const vaultAccent = getModuleAccent("vault", palette.isDark).fg;
  const styles = useThemedStyles(createStyles);
  const { email: storedEmail, loading, apiError, clearError, startPasswordReset } = useAuthStore();
  const router = useRouter();
  const [method, setMethod] = useState<"recovery" | "backup">("recovery");

  useEffect(() => {
    clearError();
  }, [clearError]);

  const recoveryForm = useForm<{ email: string; recoveryKey: string }>({
    resolver: zodResolver(forgotPasswordRecoveryKeySchema),
    defaultValues: { email: storedEmail, recoveryKey: "" },
    mode: "onTouched",
  });

  const backupForm = useForm<{ email: string; backupCode: string }>({
    resolver: zodResolver(forgotPasswordBackupCodeSchema),
    defaultValues: { email: storedEmail, backupCode: "" },
    mode: "onTouched",
  });

  const isValid =
    method === "recovery" ? recoveryForm.formState.isValid : backupForm.formState.isValid;

  const handleVerify =
    method === "recovery"
      ? recoveryForm.handleSubmit(
          (vals) => void startPasswordReset(vals.email, "recovery", vals.recoveryKey),
        )
      : backupForm.handleSubmit(
          (vals) => void startPasswordReset(vals.email, "backup", vals.backupCode),
        );

  return (
    <Screen
      header={
        <NavHeader
          title="Reset Access"
          onBack={() => router.back()}
          right={<Text style={styles.stepText}>Step 1 of 2</Text>}
        />
      }
      footer={
        <Button
          label={loading ? "Verifying..." : "Verify Identity"}
          variant="accent"
          loading={loading}
          disabled={!isValid}
          onPress={handleVerify}
        />
      }
    >
      <View style={styles.intro}>
        <Text variant="title">Forgot password?</Text>
        <Text variant="muted">
          Verify ownership using your 24-word recovery key or a single-use backup code.
        </Text>
      </View>

      <ErrorBanner message={apiError} onDismiss={clearError} />

      <SegmentedControl
        value={method}
        onChange={(next) => {
          const currentEmail =
            method === "recovery" ? recoveryForm.getValues("email") : backupForm.getValues("email");
          if (next === "backup") {
            backupForm.setValue("email", currentEmail, { shouldValidate: Boolean(currentEmail) });
          } else {
            recoveryForm.setValue("email", currentEmail, { shouldValidate: Boolean(currentEmail) });
          }
          setMethod(next);
        }}
        options={[
          { value: "recovery", label: "24-Word Key" },
          { value: "backup", label: "Backup Code" },
        ]}
      />

      {method === "recovery" ? (
        <HudCard accent={vaultAccent}>
          <Controller
            control={recoveryForm.control}
            name="email"
            render={({ field: { value, onChange, onBlur } }) => (
              <Input
                label="Account Email"
                value={value}
                onChangeText={onChange}
                onBlur={onBlur}
                keyboardType="email-address"
                placeholder="you@domain.com"
                error={
                  recoveryForm.formState.touchedFields.email || recoveryForm.formState.isSubmitted
                    ? recoveryForm.formState.errors.email?.message
                    : undefined
                }
              />
            )}
          />
          <Controller
            control={recoveryForm.control}
            name="recoveryKey"
            render={({ field: { value, onChange, onBlur } }) => (
              <Input
                label="24-Word Recovery Key"
                value={value}
                onChangeText={onChange}
                onBlur={onBlur}
                placeholder="Enter all 24 words separated by spaces"
                multiline
                mono
                error={
                  recoveryForm.formState.touchedFields.recoveryKey ||
                  recoveryForm.formState.isSubmitted
                    ? recoveryForm.formState.errors.recoveryKey?.message
                    : undefined
                }
              />
            )}
          />
        </HudCard>
      ) : (
        <HudCard accent={vaultAccent}>
          <Controller
            control={backupForm.control}
            name="email"
            render={({ field: { value, onChange, onBlur } }) => (
              <Input
                label="Account Email"
                value={value}
                onChangeText={onChange}
                onBlur={onBlur}
                keyboardType="email-address"
                placeholder="you@domain.com"
                error={
                  backupForm.formState.touchedFields.email || backupForm.formState.isSubmitted
                    ? backupForm.formState.errors.email?.message
                    : undefined
                }
              />
            )}
          />
          <Controller
            control={backupForm.control}
            name="backupCode"
            render={({ field: { value, onChange, onBlur } }) => (
              <Input
                label="Single-Use Backup Code"
                value={value}
                onChangeText={onChange}
                onBlur={onBlur}
                placeholder="XXXX-XXXX"
                mono
                error={
                  backupForm.formState.touchedFields.backupCode || backupForm.formState.isSubmitted
                    ? backupForm.formState.errors.backupCode?.message
                    : undefined
                }
              />
            )}
          />
        </HudCard>
      )}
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
  });
