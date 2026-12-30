import { zodResolver } from "@hookform/resolvers/zod";
import { useRouter } from "expo-router";
import { useEffect, useState } from "react";
import { Controller, useForm } from "react-hook-form";
import { StyleSheet, View } from "react-native";
import { HudCard } from "../components/hud";
import { NavHeader, Screen, SegmentedControl } from "../components/primitives";
import { Button, ErrorBanner, Input, Text } from "../components/ui";
import { useTotpAutoPaste } from "../lib/use-totp-auto-paste";
import { twoFactorBackupSchema, twoFactorTotpSchema } from "../schemas/auth-schemas";
import { useAuthStore } from "../state/auth-store";
import { useThemePalette, useThemedStyles } from "../theme/bw";
import { getModuleAccent } from "../theme/module-accents";
import type { ThemePalette } from "../theme/themes";

export function TwoFactorScreen() {
  const palette = useThemePalette();
  const vaultAccent = getModuleAccent("vault", palette.isDark).fg;
  const styles = useThemedStyles(createStyles);
  const { loading, apiError, clearError, verifyTwoFactor, cancelTwoFactor } = useAuthStore();
  const router = useRouter();
  const [mode, setMode] = useState<"totp" | "backup">("totp");

  const {
    control,
    handleSubmit,
    reset,
    setValue,
    watch,
    formState: { errors, isValid, touchedFields, isSubmitted },
  } = useForm<{ code: string }>({
    resolver: zodResolver(mode === "totp" ? twoFactorTotpSchema : twoFactorBackupSchema),
    defaultValues: { code: "" },
    mode: "onChange",
  });

  const codeValue = watch("code");

  useEffect(() => {
    clearError();
  }, [clearError]);

  useTotpAutoPaste(
    (code) => setValue("code", code, { shouldValidate: true, shouldTouch: true }),
    mode === "totp",
    codeValue,
  );

  return (
    <Screen
      header={
        <NavHeader
          title="Verification"
          onBack={() => {
            cancelTwoFactor();
            router.replace("/sign-in");
          }}
        />
      }
      footer={
        <Button
          label={loading ? "Verifying..." : "Verify"}
          variant="accent"
          loading={loading}
          disabled={!isValid}
          onPress={handleSubmit((vals) => void verifyTwoFactor(mode, vals.code))}
        />
      }
    >
      <View style={styles.intro}>
        <Text variant="title">Two-factor check</Text>
        <Text variant="muted">
          Enter the 6-digit code from your authenticator app or use a backup code.
        </Text>
      </View>

      <ErrorBanner message={apiError} onDismiss={clearError} />

      <SegmentedControl
        value={mode}
        onChange={(val) => {
          setMode(val);
          reset({ code: "" });
        }}
        options={[
          { value: "totp", label: "Authenticator" },
          { value: "backup", label: "Backup Code" },
        ]}
      />

      <HudCard accent={vaultAccent}>
        <Controller
          control={control}
          name="code"
          render={({ field: { value, onChange, onBlur } }) => (
            <Input
              label={mode === "totp" ? "6-Digit Code" : "Backup Code"}
              value={value}
              onChangeText={onChange}
              onBlur={onBlur}
              placeholder={mode === "totp" ? "000000" : "XXXX-XXXX"}
              keyboardType={mode === "totp" ? "number-pad" : "default"}
              textContentType={mode === "totp" ? "oneTimeCode" : "none"}
              autoComplete={mode === "totp" ? "one-time-code" : "off"}
              maxLength={mode === "totp" ? 6 : 16}
              style={styles.codeInput}
              mono
              error={touchedFields.code || isSubmitted ? errors.code?.message : undefined}
            />
          )}
        />
      </HudCard>
    </Screen>
  );
}

const createStyles = (_palette: ThemePalette) =>
  StyleSheet.create({
    intro: { gap: 4 },
    codeInput: { fontSize: 22, textAlign: "center", letterSpacing: 6 },
  });
