import { zodResolver } from "@hookform/resolvers/zod";
import { useRouter } from "expo-router";
import { useEffect, useRef, useState } from "react";
import { Controller, useForm } from "react-hook-form";
import {
  KeyboardAvoidingView,
  Modal,
  Platform,
  Pressable,
  Text as RNText,
  ScrollView,
  StyleSheet,
  View,
} from "react-native";
import { ModalSafeArea, NavHeader, Row, Screen, SectionLabel } from "../components/primitives";
import { Badge, Button, Card, ErrorBanner, Input, QrCode, Text } from "../components/ui";
import { copyToClipboard } from "../lib/clipboard";
import { useTotpAutoPaste } from "../lib/use-totp-auto-paste";
import {
  type PasswordConfirmValues,
  passwordConfirmSchema,
  twoFactorTotpSchema,
} from "../schemas/auth-schemas";
import { useAuthStore } from "../state/auth-store";
import { useThemePalette, useThemedStyles } from "../theme/bw";
import type { ThemePalette } from "../theme/themes";

export function TwoFactorSettingsScreen() {
  const palette = useThemePalette();
  const styles = useThemedStyles(createStyles);
  const {
    twoFactorEnabled,
    totpSecret,
    totpUri,
    backupCodes,
    loading,
    apiError,
    clearError,
    startTwoFactorSetup,
    confirmTwoFactorInSettings,
    disableTwoFactor,
  } = useAuthStore();
  const router = useRouter();

  const [configuring, setConfiguring] = useState(false);
  const [copiedSecret, setCopiedSecret] = useState(false);
  const [copiedCodes, setCopiedCodes] = useState(false);
  const [confirmDisable, setConfirmDisable] = useState(false);
  const copyTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  useEffect(() => {
    return () => {
      if (copyTimerRef.current) clearTimeout(copyTimerRef.current);
    };
  }, []);

  const {
    control,
    handleSubmit,
    reset,
    setValue,
    watch,
    formState: { errors, isValid, touchedFields, isSubmitted },
  } = useForm<{ code: string }>({
    resolver: zodResolver(twoFactorTotpSchema),
    defaultValues: { code: "" },
    mode: "onChange",
  });
  const totpInputValue = watch("code");

  const {
    control: disableControl,
    handleSubmit: handleDisableSubmit,
    reset: resetDisableForm,
    formState: {
      errors: disableErrors,
      isValid: isDisableValid,
      touchedFields: disableTouched,
      isSubmitted: isDisableSubmitted,
    },
  } = useForm<PasswordConfirmValues>({
    resolver: zodResolver(passwordConfirmSchema),
    defaultValues: { password: "" },
    mode: "onTouched",
  });

  const inSetupMode = !twoFactorEnabled || configuring;

  useTotpAutoPaste(
    (code) => setValue("code", code, { shouldValidate: true, shouldTouch: true }),
    inSetupMode,
    totpInputValue,
  );

  useEffect(() => {
    clearError();
  }, [clearError]);

  useEffect(() => {
    if (inSetupMode && !totpUri) {
      void startTwoFactorSetup();
    }
  }, [inSetupMode, totpUri, startTwoFactorSetup]);

  const handleReconfigure = async () => {
    setCopiedSecret(false);
    reset({ code: "" });
    const ok = await startTwoFactorSetup();
    if (ok) {
      setConfiguring(true);
    }
  };

  const handleVerifyEnable = async (code: string) => {
    const ok = await confirmTwoFactorInSettings(code);
    if (ok) {
      setConfiguring(false);
      reset({ code: "" });
    }
  };

  const handleDisable = async (password: string) => {
    const ok = await disableTwoFactor(password);
    if (ok) {
      setConfirmDisable(false);
      setConfiguring(false);
      resetDisableForm({ password: "" });
    }
  };

  return (
    <Screen
      header={
        <NavHeader
          title="Two-Factor Auth"
          onBack={() => {
            clearError();
            router.back();
          }}
        />
      }
    >
      <ErrorBanner message={apiError} onDismiss={clearError} />

      {!inSetupMode ? (
        <>
          <Card>
            <View style={styles.statusHeader}>
              <View style={styles.statusText}>
                <Text variant="subtitle">Authenticator Active</Text>
                <Text variant="muted">
                  Your account requires a 6-digit TOTP code or backup code when signing in.
                </Text>
              </View>
              <Badge label="Enabled" />
            </View>
          </Card>

          {backupCodes.length > 0 ? (
            <>
              <SectionLabel label="Backup Codes" />
              <Card>
                <Text variant="muted">
                  Store these single-use recovery codes somewhere safe in case you lose your
                  authenticator device.
                </Text>
                <View style={styles.codeGrid}>
                  {backupCodes.map((item) => (
                    <View key={item.code} style={styles.codeCell}>
                      <Text variant="mono" style={[styles.codeText, item.used && styles.codeUsed]}>
                        {item.code}
                      </Text>
                    </View>
                  ))}
                </View>
                <Button
                  label={copiedCodes ? "Copied Backup Codes" : "Copy All Backup Codes"}
                  variant="outline"
                  size="sm"
                  onPress={() => {
                    void copyToClipboard(backupCodes.map((c) => c.code).join("\n"));
                    setCopiedCodes(true);
                    if (copyTimerRef.current) clearTimeout(copyTimerRef.current);
                    copyTimerRef.current = setTimeout(() => setCopiedCodes(false), 2000);
                  }}
                />
              </Card>
            </>
          ) : null}

          <View style={styles.actions}>
            <Button
              label={loading ? "Preparing..." : "Reconfigure Authenticator"}
              variant="outline"
              loading={loading}
              onPress={() => void handleReconfigure()}
            />
            <Pressable
              onPress={() => setConfirmDisable(true)}
              style={({ pressed }) => [styles.dangerBtn, pressed && styles.dangerBtnPressed]}
            >
              <RNText style={styles.dangerBtnText}>Disable Two-Factor Auth</RNText>
            </Pressable>
          </View>
        </>
      ) : (
        <>
          <View style={styles.intro}>
            <Text variant="title">
              {twoFactorEnabled ? "Reconfigure 2FA" : "Enable Two-Factor Auth"}
            </Text>
            <Text variant="muted">
              Scan this QR code with your authenticator app, then enter the 6-digit verification
              code to activate.
            </Text>
          </View>

          <Card style={styles.qrCard}>
            {totpUri ? (
              <QrCode value={totpUri} size={184} />
            ) : (
              <View style={styles.qrPlaceholder}>
                <Text variant="muted">Generating QR code...</Text>
              </View>
            )}
            <Row label="Setup Key" value={totpSecret || "Loading..."} mono />
            <Button
              label={copiedSecret ? "Copied Key" : "Copy Setup Key"}
              variant="outline"
              size="sm"
              disabled={!totpSecret}
              onPress={() => {
                if (totpSecret) void copyToClipboard(totpSecret);
                setCopiedSecret(true);
              }}
            />
          </Card>

          {backupCodes.length > 0 ? (
            <>
              <SectionLabel label="New Backup Codes" />
              <Card>
                <Text variant="muted">
                  Save these 8 single-use backup codes. Each code works once if you lose access to
                  your authenticator.
                </Text>
                <View style={styles.codeGrid}>
                  {backupCodes.map((item) => (
                    <View key={item.code} style={styles.codeCell}>
                      <Text variant="mono" style={styles.codeText}>
                        {item.code}
                      </Text>
                    </View>
                  ))}
                </View>
              </Card>
            </>
          ) : null}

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
                  textContentType="oneTimeCode"
                  autoComplete="one-time-code"
                  maxLength={6}
                  style={styles.codeInput}
                  mono
                  error={touchedFields.code || isSubmitted ? errors.code?.message : undefined}
                />
              )}
            />
            <Button
              label={loading ? "Verifying..." : "Verify & Enable"}
              loading={loading}
              disabled={!isValid || !totpSecret}
              onPress={handleSubmit((vals) => void handleVerifyEnable(vals.code))}
            />
            {configuring ? (
              <Button
                label="Cancel"
                variant="ghost"
                onPress={() => {
                  clearError();
                  setConfiguring(false);
                }}
              />
            ) : null}
          </Card>
        </>
      )}

      <Modal
        visible={confirmDisable}
        animationType="slide"
        presentationStyle="pageSheet"
        onRequestClose={() => setConfirmDisable(false)}
      >
        <ModalSafeArea style={styles.modalSafe}>
          <NavHeader
            title="Disable 2FA"
            onBack={() => {
              clearError();
              resetDisableForm({ password: "" });
              setConfirmDisable(false);
            }}
          />
          <KeyboardAvoidingView
            style={{ flex: 1 }}
            behavior={Platform.OS === "ios" ? "padding" : "height"}
          >
            <ScrollView
              contentContainerStyle={styles.modalBody}
              keyboardShouldPersistTaps="handled"
            >
              <Text variant="title">Turn off Two-Factor Auth?</Text>
              <Text variant="muted">
                Enter your current password to confirm. Signing in will only require your email and
                password.
              </Text>
              <ErrorBanner message={apiError} onDismiss={clearError} />
              <Controller
                control={disableControl}
                name="password"
                render={({ field: { value, onChange, onBlur } }) => (
                  <Input
                    label="Current Password"
                    value={value}
                    onChangeText={onChange}
                    onBlur={onBlur}
                    placeholder="Enter your password"
                    secureTextEntry
                    error={
                      disableTouched.password || isDisableSubmitted
                        ? disableErrors.password?.message
                        : undefined
                    }
                  />
                )}
              />
              <View style={styles.modalActions}>
                <Button
                  label={loading ? "Disabling..." : "Yes, Disable 2FA"}
                  variant="outline"
                  loading={loading}
                  disabled={!isDisableValid || loading}
                  onPress={handleDisableSubmit((vals) => void handleDisable(vals.password))}
                />
                <Button
                  label="Keep 2FA Enabled"
                  onPress={() => {
                    clearError();
                    resetDisableForm({ password: "" });
                    setConfirmDisable(false);
                  }}
                />
              </View>
            </ScrollView>
          </KeyboardAvoidingView>
        </ModalSafeArea>
      </Modal>
    </Screen>
  );
}

const createStyles = (palette: ThemePalette) =>
  StyleSheet.create({
    intro: { gap: 4 },
    statusHeader: {
      flexDirection: "row",
      alignItems: "flex-start",
      justifyContent: "space-between",
      gap: 12,
    },
    statusText: { flex: 1, gap: 4 },
    errorBanner: {
      backgroundColor: palette.dangerSurface,
      borderWidth: 1,
      borderColor: palette.danger,
      borderRadius: 10,
      padding: 12,
    },
    errorBannerText: { color: palette.danger, fontSize: 13, fontWeight: "500" },
    qrCard: { alignItems: "center" },
    qrPlaceholder: {
      width: 184,
      height: 184,
      borderRadius: 12,
      borderWidth: 1,
      borderColor: palette.border,
      backgroundColor: palette.surfaceAlt,
      alignItems: "center",
      justifyContent: "center",
    },
    codeGrid: {
      flexDirection: "row",
      flexWrap: "wrap",
      gap: 8,
    },
    codeCell: {
      width: "48%",
      backgroundColor: palette.surfaceAlt,
      borderWidth: 1,
      borderColor: palette.border,
      borderRadius: 8,
      paddingVertical: 8,
      paddingHorizontal: 10,
      alignItems: "center",
    },
    codeText: { fontSize: 13, fontWeight: "600", color: palette.fg },
    codeUsed: { textDecorationLine: "line-through", color: palette.fgMuted },
    codeInput: { fontSize: 20, textAlign: "center", letterSpacing: 6 },
    actions: { gap: 10, marginTop: 4 },
    dangerBtn: {
      height: 46,
      borderRadius: 10,
      borderWidth: 1,
      borderColor: palette.danger,
      backgroundColor: palette.dangerSurface,
      alignItems: "center",
      justifyContent: "center",
    },
    dangerBtnPressed: { opacity: 0.78 },
    dangerBtnText: { color: palette.danger, fontSize: 15, fontWeight: "600" },
    dangerBtnSolid: {
      height: 46,
      borderRadius: 10,
      backgroundColor: palette.danger,
      flexDirection: "row",
      gap: 8,
      alignItems: "center",
      justifyContent: "center",
    },
    dangerBtnSolidText: { color: palette.bg, fontSize: 15, fontWeight: "600" },
    modalSafe: { flex: 1, backgroundColor: palette.bg },
    modalBody: { padding: 16, gap: 16 },
    modalActions: { gap: 10, marginTop: 8 },
  });
