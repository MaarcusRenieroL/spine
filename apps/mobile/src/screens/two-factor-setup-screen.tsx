import { zodResolver } from "@hookform/resolvers/zod";
import { useEffect, useRef, useState } from "react";
import { Controller, useForm } from "react-hook-form";
import { StyleSheet, View } from "react-native";
import { HudCard } from "../components/hud";
import { OnboardingProgressBar } from "../components/onboarding/onboarding-progress-bar";
import { NavHeader, Row, Screen } from "../components/primitives";
import { Button, ErrorBanner, Input, QrCode, Text } from "../components/ui";
import { copyToClipboard } from "../lib/clipboard";
import { useTotpAutoPaste } from "../lib/use-totp-auto-paste";
import { twoFactorTotpSchema } from "../schemas/auth-schemas";
import { useAuthStore } from "../state/auth-store";
import { useThemePalette, useThemedStyles } from "../theme/bw";
import { getModuleAccent } from "../theme/module-accents";
import type { ThemePalette } from "../theme/themes";

export function TwoFactorSetupScreen() {
  const palette = useThemePalette();
  const vaultAccent = getModuleAccent("vault", palette.isDark).fg;
  const styles = useThemedStyles(createStyles);
  const {
    totpSecret,
    totpUri,
    loading,
    apiError,
    clearError,
    completeTwoFactorSetup,
    skipTwoFactorSetup,
  } = useAuthStore();
  const [copiedSecret, setCopiedSecret] = useState(false);
  const copyTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  useEffect(() => {
    return () => {
      if (copyTimerRef.current) clearTimeout(copyTimerRef.current);
    };
  }, []);

  const {
    control,
    handleSubmit,
    setValue,
    watch,
    formState: { errors, isValid, touchedFields, isSubmitted },
  } = useForm<{ code: string }>({
    resolver: zodResolver(twoFactorTotpSchema),
    defaultValues: { code: "" },
    mode: "onChange",
  });

  const codeValue = watch("code");

  useEffect(() => {
    clearError();
  }, [clearError]);

  useTotpAutoPaste(
    (code) => setValue("code", code, { shouldValidate: true, shouldTouch: true }),
    true,
    codeValue,
  );

  const qrValue = totpUri || (totpSecret ? `otpauth://totp/Spine?secret=${totpSecret}` : "");

  return (
    <Screen
      header={<NavHeader title="Two-Factor Auth" />}
      footer={
        <View style={styles.footerStack}>
          <Button
            label={loading ? "Verifying..." : "Verify & Continue"}
            variant="accent"
            loading={loading}
            disabled={!isValid}
            onPress={handleSubmit((vals) => void completeTwoFactorSetup(vals.code))}
          />
          <Button label="Skip for now" variant="ghost" onPress={skipTwoFactorSetup} />
        </View>
      }
    >
      <OnboardingProgressBar step={2} totalSteps={6} label="2FA" />
      <View style={styles.intro}>
        <Text variant="title">Protect with 2FA</Text>
        <Text variant="muted">
          Scan this QR code with your authenticator app, then enter the 6-digit verification code.
        </Text>
      </View>

      <ErrorBanner message={apiError} onDismiss={clearError} />

      <HudCard accent={vaultAccent} style={styles.qrCard}>
        {qrValue ? (
          <QrCode value={qrValue} size={184} />
        ) : (
          <Text variant="muted">Generating 2FA secret...</Text>
        )}
        <Row label="Setup Key" value={totpSecret || "Loading..."} mono truncateValue={false} />
        <Button
          label={copiedSecret ? "Copied Key" : "Copy Setup Key"}
          variant="outline"
          size="sm"
          disabled={!totpSecret}
          onPress={() => {
            if (!totpSecret) return;
            void copyToClipboard(totpSecret);
            setCopiedSecret(true);
            if (copyTimerRef.current) clearTimeout(copyTimerRef.current);
            copyTimerRef.current = setTimeout(() => setCopiedSecret(false), 2000);
          }}
        />
      </HudCard>

      <HudCard accent={vaultAccent}>
        <Controller
          control={control}
          name="code"
          render={({ field: { value, onChange, onBlur } }) => (
            <Input
              label="6-Digit Authenticator Code"
              value={value}
              onChangeText={onChange}
              onBlur={onBlur}
              placeholder="000000"
              keyboardType="number-pad"
              textContentType="oneTimeCode"
              autoComplete="one-time-code"
              maxLength={6}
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

const createStyles = (palette: ThemePalette) =>
  StyleSheet.create({
    stepText: { color: palette.fgMuted, fontSize: 12.5, fontWeight: "500" },
    intro: { gap: 4 },
    qrCard: { alignItems: "center" },
    codeInput: { fontSize: 20, textAlign: "center", letterSpacing: 6 },
    footerStack: { gap: 4 },
  });
