import { zodResolver } from "@hookform/resolvers/zod";
import { useState } from "react";
import { Controller, useForm } from "react-hook-form";
import { Text as RNText, StyleSheet, View } from "react-native";
import { NavHeader, Row, Screen } from "../components/primitives";
import { Button, Card, Input, QrCode, Text } from "../components/ui";
import { copyToClipboard } from "../lib/clipboard";
import { twoFactorTotpSchema } from "../schemas/auth-schemas";
import { useAuthStore } from "../state/auth-store";
import { BW } from "../theme/bw";

export function TwoFactorSetupScreen() {
  const { totpSecret, totpUri, loading, apiError, completeTwoFactorSetup, skipTwoFactorSetup } =
    useAuthStore();
  const [copiedSecret, setCopiedSecret] = useState(false);

  const {
    control,
    handleSubmit,
    formState: { errors, isValid, touchedFields, isSubmitted },
  } = useForm<{ code: string }>({
    resolver: zodResolver(twoFactorTotpSchema),
    defaultValues: { code: "" },
    mode: "onTouched",
  });

  const qrValue = totpUri || `otpauth://totp/Spine?secret=${totpSecret || "JBSWY3DPEHPK3PXP"}`;

  return (
    <Screen
      header={
        <NavHeader
          title="Two-Factor Auth"
          right={<Text style={styles.stepText}>Step 2 of 4</Text>}
        />
      }
      footer={
        <View style={styles.footerStack}>
          <Button
            label={loading ? "Verifying..." : "Verify & Continue"}
            loading={loading}
            disabled={!isValid}
            onPress={handleSubmit((vals) => void completeTwoFactorSetup(vals.code))}
          />
          <Button label="Skip for now" variant="ghost" onPress={skipTwoFactorSetup} />
        </View>
      }
    >
      <View style={styles.intro}>
        <Text variant="title">Protect with 2FA</Text>
        <Text variant="muted">
          Scan this QR code with your authenticator app, then enter the 6-digit verification code.
        </Text>
      </View>

      {apiError ? (
        <View style={styles.errorBanner}>
          <RNText style={styles.errorBannerText}>{apiError}</RNText>
        </View>
      ) : null}

      <Card style={styles.qrCard}>
        <QrCode value={qrValue} size={184} />
        <Row label="Setup Key" value={totpSecret || "Loading..."} mono />
        <Button
          label={copiedSecret ? "Copied Key" : "Copy Setup Key"}
          variant="outline"
          size="sm"
          onPress={() => {
            if (totpSecret) void copyToClipboard(totpSecret);
            setCopiedSecret(true);
          }}
        />
      </Card>

      <Card>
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
              style={styles.codeInput}
              mono
              error={touchedFields.code || isSubmitted ? errors.code?.message : undefined}
            />
          )}
        />
      </Card>
    </Screen>
  );
}

const styles = StyleSheet.create({
  stepText: { color: BW.fgMuted, fontSize: 12.5, fontWeight: "500" },
  intro: { gap: 4 },
  errorBanner: {
    backgroundColor: BW.dangerSurface,
    borderWidth: 1,
    borderColor: BW.danger,
    borderRadius: 10,
    padding: 12,
  },
  errorBannerText: { color: BW.danger, fontSize: 13, fontWeight: "500" },
  qrCard: { alignItems: "center" },
  codeInput: { fontSize: 20, textAlign: "center", letterSpacing: 6 },
  footerStack: { gap: 4 },
});
