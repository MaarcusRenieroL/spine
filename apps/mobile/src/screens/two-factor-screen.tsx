import { zodResolver } from "@hookform/resolvers/zod";
import { useRouter } from "expo-router";
import { useState } from "react";
import { Controller, useForm } from "react-hook-form";
import { Text as RNText, StyleSheet, View } from "react-native";
import { NavHeader, Screen, SegmentedControl } from "../components/primitives";
import { Button, Card, Input, Text } from "../components/ui";
import { twoFactorBackupSchema, twoFactorTotpSchema } from "../schemas/auth-schemas";
import { useAuthStore } from "../state/auth-store";
import { useThemedStyles } from "../theme/bw";
import type { ThemePalette } from "../theme/themes";

export function TwoFactorScreen() {
  const styles = useThemedStyles(createStyles);
  const { loading, apiError, verifyTwoFactor } = useAuthStore();
  const router = useRouter();
  const [mode, setMode] = useState<"totp" | "backup">("totp");

  const {
    control,
    handleSubmit,
    reset,
    formState: { errors, isValid, touchedFields, isSubmitted },
  } = useForm<{ code: string }>({
    resolver: zodResolver(mode === "totp" ? twoFactorTotpSchema : twoFactorBackupSchema),
    defaultValues: { code: "" },
    mode: "onTouched",
  });

  return (
    <Screen
      header={<NavHeader title="Verification" onBack={() => router.back()} />}
      footer={
        <Button
          label={loading ? "Verifying..." : "Verify"}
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

      {apiError ? (
        <View style={styles.errorBanner}>
          <RNText style={styles.errorBannerText}>{apiError}</RNText>
        </View>
      ) : null}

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

      <Card>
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
    codeInput: { fontSize: 22, textAlign: "center", letterSpacing: 6 },
  });
