import { zodResolver } from "@hookform/resolvers/zod";
import { useRouter } from "expo-router";
import { useEffect, useMemo, useRef, useState } from "react";
import { Controller, useForm } from "react-hook-form";
import { Pressable, Text as RNText, StyleSheet, View } from "react-native";
import {
  BottomSheet,
  CellText,
  DataTable,
  HudCard,
  type TableDensity,
  type TableSort,
} from "../components/hud";
import { NavHeader, Row, Screen, SectionLabel } from "../components/primitives";
import { Badge, Button, ErrorBanner, Input, QrCode, Text } from "../components/ui";
import { copyToClipboard } from "../lib/clipboard";
import { useTotpAutoPaste } from "../lib/use-totp-auto-paste";
import {
  type PasswordConfirmValues,
  passwordConfirmSchema,
  twoFactorTotpSchema,
} from "../schemas/auth-schemas";
import { useAuthStore } from "../state/auth-store";
import { useThemePalette, useThemedStyles } from "../theme/bw";
import { getModuleAccent } from "../theme/module-accents";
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
  const [codeDensity, setCodeDensity] = useState<TableDensity>("compact");
  const [codeSort, setCodeSort] = useState<TableSort>({ key: "status", dir: "asc" });
  const copyTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const vaultAccent = getModuleAccent("vault", palette.isDark);

  const sortedBackupCodes = useMemo(() => {
    const list = [...backupCodes];
    list.sort((a, b) => {
      let cmp = 0;
      if (codeSort.key === "code") cmp = a.code.localeCompare(b.code);
      else cmp = Number(a.used) - Number(b.used);
      return codeSort.dir === "asc" ? cmp : -cmp;
    });
    return list;
  }, [backupCodes, codeSort]);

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
          <HudCard accent={vaultAccent.fg}>
            <View style={styles.statusHeader}>
              <View style={styles.statusText}>
                <RNText style={styles.heroTitle}>Authenticator Active</RNText>
                <Text variant="muted">
                  Your account requires a 6-digit TOTP code or backup code when signing in.
                </Text>
              </View>
              <Badge label="Enabled" tone="accent" />
            </View>
          </HudCard>

          {backupCodes.length > 0 ? (
            <>
              <SectionLabel label="Backup Codes" />
              <DataTable
                title="Recovery Codes"
                rows={sortedBackupCodes}
                rowKey={(item) => item.code}
                density={codeDensity}
                onDensityChange={setCodeDensity}
                sort={codeSort}
                onSortChange={setCodeSort}
                columns={[
                  {
                    key: "code",
                    label: "Code",
                    sortable: true,
                    render: (item) => (
                      <CellText mono muted={item.used} strike={item.used}>
                        {item.code}
                      </CellText>
                    ),
                  },
                  {
                    key: "status",
                    label: "Status",
                    width: 100,
                    align: "right",
                    sortable: true,
                    render: (item) => (
                      <CellText mono color={item.used ? palette.fgMuted : vaultAccent.fg}>
                        {item.used ? "Used" : "Available"}
                      </CellText>
                    ),
                  },
                ]}
              />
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
            <RNText style={styles.heroTitle}>
              {twoFactorEnabled ? "Reconfigure 2FA" : "Enable Two-Factor Auth"}
            </RNText>
            <Text variant="muted">
              Scan this QR code with your authenticator app, then enter the 6-digit verification
              code to activate.
            </Text>
          </View>

          <HudCard accent={vaultAccent.fg} style={styles.qrCard}>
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
          </HudCard>

          {backupCodes.length > 0 ? (
            <>
              <SectionLabel label="New Backup Codes" />
              <DataTable
                title="Save These 8 Codes"
                rows={sortedBackupCodes}
                rowKey={(item) => item.code}
                density={codeDensity}
                onDensityChange={setCodeDensity}
                sort={codeSort}
                onSortChange={setCodeSort}
                columns={[
                  {
                    key: "code",
                    label: "Code",
                    sortable: true,
                    render: (item) => <CellText mono>{item.code}</CellText>,
                  },
                  {
                    key: "status",
                    label: "Status",
                    width: 100,
                    align: "right",
                    sortable: true,
                    render: () => (
                      <CellText mono color={vaultAccent.fg}>
                        Single-use
                      </CellText>
                    ),
                  },
                ]}
              />
            </>
          ) : null}

          <HudCard>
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
              variant="accent"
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
          </HudCard>
        </>
      )}

      <BottomSheet
        visible={confirmDisable}
        title="Disable 2FA"
        subtitle="Enter your current password to turn off Two-Factor Auth."
        onClose={() => {
          clearError();
          resetDisableForm({ password: "" });
          setConfirmDisable(false);
        }}
        footer={
          <>
            <Button
              label={loading ? "Disabling..." : "Yes, Disable 2FA"}
              variant="accent"
              loading={loading}
              disabled={!isDisableValid || loading}
              onPress={handleDisableSubmit((vals) => void handleDisable(vals.password))}
            />
            <Button
              label="Keep 2FA Enabled"
              variant="outline"
              onPress={() => {
                clearError();
                resetDisableForm({ password: "" });
                setConfirmDisable(false);
              }}
            />
          </>
        }
      >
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
      </BottomSheet>
    </Screen>
  );
}

const createStyles = (palette: ThemePalette) =>
  StyleSheet.create({
    intro: { gap: 4 },
    heroTitle: {
      fontSize: 20,
      fontWeight: "900",
      letterSpacing: -0.4,
      color: palette.fg,
    },
    statusHeader: {
      flexDirection: "row",
      alignItems: "flex-start",
      justifyContent: "space-between",
      gap: 12,
    },
    statusText: { flex: 1, gap: 4 },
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
    codeInput: { fontSize: 20, textAlign: "center", letterSpacing: 6 },
    actions: { gap: 10, marginTop: 4 },
    dangerBtn: {
      height: 46,
      borderRadius: 12,
      borderWidth: 1,
      borderColor: palette.danger,
      backgroundColor: palette.dangerSurface,
      alignItems: "center",
      justifyContent: "center",
    },
    dangerBtnPressed: { opacity: 0.78 },
    dangerBtnText: { color: palette.danger, fontSize: 15, fontWeight: "700" },
  });
