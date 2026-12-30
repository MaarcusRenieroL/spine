import { zodResolver } from "@hookform/resolvers/zod";
import { useRouter } from "expo-router";
import { useEffect, useState } from "react";
import { Controller, useForm } from "react-hook-form";
import { ActivityIndicator, Text as RNText, StyleSheet, View } from "react-native";
import { HudCard } from "../components/hud";
import { NavHeader, Screen, SectionLabel, SwitchRow } from "../components/primitives";
import { Badge, Button, Input, PasswordStrengthInput, Select, Text } from "../components/ui";
import { copySensitiveToClipboard } from "../lib/clipboard";
import {
  type VaultRecoverValues,
  type VaultSetupValues,
  type VaultUnlockValues,
  vaultRecoverSchema,
  vaultSetupSchema,
  vaultUnlockSchema,
} from "../schemas/vault-schemas";
import { useVaultKeyStore } from "../state/vault-key-store";
import { useThemePalette, useThemedStyles } from "../theme/bw";
import { getModuleAccent } from "../theme/module-accents";
import type { ThemePalette } from "../theme/themes";

export function VaultSecurityScreen() {
  const palette = useThemePalette();
  const vaultAccent = getModuleAccent("vault", palette.isDark).fg;
  const styles = useThemedStyles(createStyles);
  const router = useRouter();
  const {
    configurationStatus,
    unlocked,
    biometricVaultEnabled,
    pendingRecoveryWords,
    recoveryDraftMatchesBundle,
    fetching,
    loading,
    error,
    clearError,
    fetchVaultKeys,
    setupVaultMasterPassword,
    acknowledgeRecoveryKey,
    discardRecoveryKeyDraft,
    unlockWithMasterPassword,
    unlockWithBiometrics,
    setBiometricVaultEnabled,
    setVaultPreferences,
    autoLockTimeoutSec,
    clipboardClearSec,
    preventScreenCapture,
    recoverWithRecoveryKey,
    lockVault,
  } = useVaultKeyStore();

  const [showRecovery, setShowRecovery] = useState(false);
  const [copiedRecovery, setCopiedRecovery] = useState(false);
  const [discardArmed, setDiscardArmed] = useState(false);
  const [activeAction, setActiveAction] = useState<
    "setup" | "unlock" | "biometric" | "recover" | null
  >(null);

  const setupForm = useForm<VaultSetupValues>({
    resolver: zodResolver(vaultSetupSchema),
    defaultValues: { masterPassword: "", confirmPassword: "" },
    mode: "onTouched",
  });

  const unlockForm = useForm<VaultUnlockValues>({
    resolver: zodResolver(vaultUnlockSchema),
    defaultValues: { masterPassword: "" },
    mode: "onTouched",
  });

  const recoverForm = useForm<VaultRecoverValues>({
    resolver: zodResolver(vaultRecoverSchema),
    defaultValues: { recoveryKey: "", newPassword: "", confirmNewPassword: "" },
    mode: "onTouched",
  });

  useEffect(() => {
    void fetchVaultKeys();
  }, [fetchVaultKeys]);

  useEffect(() => {
    if (unlocked) return;
    // A lock boundary must discard every plaintext credential still held by
    // the forms, even when this screen stays mounted in the background.
    setupForm.reset();
    unlockForm.reset();
    recoverForm.reset();
    setShowRecovery(false);
    setCopiedRecovery(false);
    setDiscardArmed(false);
  }, [unlocked, setupForm, unlockForm, recoverForm]);

  const handleSetup = setupForm.handleSubmit(async (vals) => {
    clearError();
    setActiveAction("setup");
    try {
      const ok = await setupVaultMasterPassword(vals.masterPassword);
      if (ok) {
        setupForm.reset();
      }
    } finally {
      setActiveAction(null);
    }
  });

  const handleUnlock = unlockForm.handleSubmit(async (vals) => {
    clearError();
    setActiveAction("unlock");
    try {
      const ok = await unlockWithMasterPassword(vals.masterPassword);
      if (ok) {
        unlockForm.reset();
      }
    } finally {
      setActiveAction(null);
    }
  });

  const handleBiometricUnlock = async () => {
    clearError();
    setActiveAction("biometric");
    try {
      await unlockWithBiometrics();
    } finally {
      setActiveAction(null);
    }
  };

  const handleRecover = recoverForm.handleSubmit(async (vals) => {
    clearError();
    setActiveAction("recover");
    try {
      const ok = await recoverWithRecoveryKey(vals.recoveryKey, vals.newPassword);
      if (ok) {
        recoverForm.reset();
        setShowRecovery(false);
      }
    } finally {
      setActiveAction(null);
    }
  });

  return (
    <Screen>
      <NavHeader
        title="Vault Key Security"
        onBack={() => {
          clearError();
          router.back();
        }}
      />

      {error ? (
        <View style={styles.errorBanner}>
          <RNText style={styles.errorText}>{error}</RNText>
        </View>
      ) : null}

      {pendingRecoveryWords.length > 0 ? (
        <HudCard accent={vaultAccent}>
          <View style={styles.rowBetween}>
            <Text variant="subtitle">Vault Recovery Key</Text>
            <Badge
              label={recoveryDraftMatchesBundle === false ? "Does Not Match" : "Save Offline"}
              inverted={recoveryDraftMatchesBundle !== false}
            />
          </View>
          <Text variant="muted">
            This 24-word key is the only way to recover your Vault and encrypted journal if you
            forget your Master Password. The server never sees it.
          </Text>
          {recoveryDraftMatchesBundle === false ? (
            <Text variant="muted">
              This Recovery Key belongs to a different Vault key than the one this account currently
              uses. It cannot recover the current Vault. Keep it only if it belongs to another
              Vault; otherwise discard it after confirming you have another recovery method.
            </Text>
          ) : null}
          <View style={styles.wordsGrid}>
            {pendingRecoveryWords.map((word, idx) => (
              <View key={`${idx}-${word}`} style={styles.wordPill}>
                <RNText style={styles.wordIdx}>{idx + 1}.</RNText>
                <RNText style={styles.wordText}>{word}</RNText>
              </View>
            ))}
          </View>
          <Button
            label={
              copiedRecovery ? `Copied (auto-clears in ${clipboardClearSec}s)` : "Copy 24-Word Key"
            }
            variant="outline"
            onPress={() => {
              void copySensitiveToClipboard(pendingRecoveryWords.join(" "));
              setCopiedRecovery(true);
            }}
          />
          {recoveryDraftMatchesBundle === false ? (
            <Button
              label={discardArmed ? "Tap Again to Discard" : "Discard Mismatched Recovery Key"}
              variant="outline"
              onPress={() => {
                if (!discardArmed) {
                  setDiscardArmed(true);
                  return;
                }
                setDiscardArmed(false);
                void discardRecoveryKeyDraft();
              }}
            />
          ) : (
            <Button label="I Saved My Recovery Key" onPress={() => void acknowledgeRecoveryKey()} />
          )}
        </HudCard>
      ) : fetching && configurationStatus === "unknown" ? (
        <HudCard accent={vaultAccent}>
          <View style={styles.loadingState}>
            <ActivityIndicator size="small" color={palette.fg} />
            <Text variant="muted">Loading vault security...</Text>
          </View>
        </HudCard>
      ) : configurationStatus === "unknown" ? (
        <HudCard accent={vaultAccent}>
          <Text variant="subtitle">Vault Status Unknown</Text>
          <Text variant="muted">
            Spine could not determine whether this account already has a Vault. Setup stays disabled
            until the server confirms the current state.
          </Text>
          <Button
            label="Retry Connection"
            loading={fetching}
            onPress={() => void fetchVaultKeys()}
          />
        </HudCard>
      ) : configurationStatus === "unconfigured" ? (
        <HudCard accent={vaultAccent}>
          <Text variant="subtitle">Set Vault Master Password</Text>
          <Text variant="muted">
            Separate from your account password. Derives your local 256-bit Data Encryption Key
            (Argon2id + AES-256-GCM + XChaCha20-Poly1305).
          </Text>
          <Controller
            control={setupForm.control}
            name="masterPassword"
            render={({ field: { value, onChange, onBlur } }) => (
              <PasswordStrengthInput
                label="Vault Master Password"
                value={value}
                onChangeText={onChange}
                onBlur={onBlur}
                placeholder="At least 8 characters"
                error={
                  setupForm.formState.touchedFields.masterPassword ||
                  setupForm.formState.isSubmitted
                    ? setupForm.formState.errors.masterPassword?.message
                    : undefined
                }
              />
            )}
          />
          <Controller
            control={setupForm.control}
            name="confirmPassword"
            render={({ field: { value, onChange, onBlur } }) => (
              <Input
                label="Confirm Master Password"
                value={value}
                onChangeText={onChange}
                onBlur={onBlur}
                placeholder="Re-enter Master Password"
                secureTextEntry
                error={
                  setupForm.formState.touchedFields.confirmPassword ||
                  setupForm.formState.isSubmitted
                    ? setupForm.formState.errors.confirmPassword?.message
                    : undefined
                }
              />
            )}
          />
          <Button
            label={activeAction === "setup" ? "Generating Keys..." : "Create Vault Keys"}
            loading={activeAction === "setup"}
            disabled={!setupForm.formState.isValid || loading}
            onPress={() => void handleSetup()}
          />
        </HudCard>
      ) : !unlocked ? (
        <>
          <HudCard accent={vaultAccent}>
            <View style={styles.rowBetween}>
              <Text variant="subtitle">Vault Locked</Text>
              <Badge label="Locked" />
            </View>
            <Controller
              control={unlockForm.control}
              name="masterPassword"
              render={({ field: { value, onChange, onBlur } }) => (
                <Input
                  label="Vault Master Password"
                  value={value}
                  onChangeText={onChange}
                  onBlur={onBlur}
                  placeholder="Enter Master Password"
                  secureTextEntry
                  onSubmitEditing={() => void handleUnlock()}
                  error={
                    unlockForm.formState.touchedFields.masterPassword ||
                    unlockForm.formState.isSubmitted
                      ? unlockForm.formState.errors.masterPassword?.message
                      : undefined
                  }
                />
              )}
            />
            <Button
              label={activeAction === "unlock" ? "Unlocking..." : "Unlock Vault"}
              loading={activeAction === "unlock"}
              disabled={!unlockForm.formState.isValid || loading}
              onPress={() => void handleUnlock()}
            />
            {biometricVaultEnabled ? (
              <Button
                label={activeAction === "biometric" ? "Verifying..." : "Unlock with Biometrics"}
                variant="outline"
                loading={activeAction === "biometric"}
                disabled={loading}
                onPress={() => void handleBiometricUnlock()}
              />
            ) : null}
          </HudCard>

          <Button
            label={showRecovery ? "Hide Recovery" : "Forgot Master Password? Use 24-Word Key"}
            variant="ghost"
            onPress={() => setShowRecovery((v) => !v)}
          />

          {showRecovery ? (
            <HudCard accent={vaultAccent}>
              <Text variant="subtitle">Recover with 24-Word Key</Text>
              <Controller
                control={recoverForm.control}
                name="recoveryKey"
                render={({ field: { value, onChange, onBlur } }) => (
                  <Input
                    label="24-Word Vault Recovery Key"
                    value={value}
                    onChangeText={onChange}
                    onBlur={onBlur}
                    placeholder="Enter 24 words separated by spaces"
                    multiline
                    error={
                      recoverForm.formState.touchedFields.recoveryKey ||
                      recoverForm.formState.isSubmitted
                        ? recoverForm.formState.errors.recoveryKey?.message
                        : undefined
                    }
                  />
                )}
              />
              <Controller
                control={recoverForm.control}
                name="newPassword"
                render={({ field: { value, onChange, onBlur } }) => (
                  <PasswordStrengthInput
                    label="New Vault Master Password"
                    value={value}
                    onChangeText={onChange}
                    onBlur={onBlur}
                    placeholder="At least 8 characters"
                    error={
                      recoverForm.formState.touchedFields.newPassword ||
                      recoverForm.formState.isSubmitted
                        ? recoverForm.formState.errors.newPassword?.message
                        : undefined
                    }
                  />
                )}
              />
              <Controller
                control={recoverForm.control}
                name="confirmNewPassword"
                render={({ field: { value, onChange, onBlur } }) => (
                  <Input
                    label="Confirm New Master Password"
                    value={value}
                    onChangeText={onChange}
                    onBlur={onBlur}
                    placeholder="Re-enter new Master Password"
                    secureTextEntry
                    error={
                      recoverForm.formState.touchedFields.confirmNewPassword ||
                      recoverForm.formState.isSubmitted
                        ? recoverForm.formState.errors.confirmNewPassword?.message
                        : undefined
                    }
                  />
                )}
              />
              <Button
                label={activeAction === "recover" ? "Recovering..." : "Recover & Set New Password"}
                loading={activeAction === "recover"}
                disabled={!recoverForm.formState.isValid || loading}
                onPress={() => void handleRecover()}
              />
            </HudCard>
          ) : null}
        </>
      ) : (
        <>
          <HudCard accent={vaultAccent}>
            <View style={styles.rowBetween}>
              <Text variant="subtitle">Vault Unlocked</Text>
              <Badge label="DEK Active" inverted />
            </View>
            <Text variant="muted">
              Your 256-bit DEK is unlocked in memory and wipes automatically when Spine backgrounds.
            </Text>
            <Button label="Lock Vault Now" variant="outline" onPress={lockVault} />
          </HudCard>

          <SectionLabel label="Biometrics" />
          <HudCard accent={vaultAccent}>
            <SwitchRow
              label="Biometric Vault Unlock"
              description="Store the DEK behind your device's biometric or passcode gate"
              value={biometricVaultEnabled}
              onValueChange={(val) => void setBiometricVaultEnabled(val)}
            />
          </HudCard>
        </>
      )}

      <SectionLabel label="Session & Screen Security" />
      <HudCard accent={vaultAccent}>
        <Select
          label="Auto-Lock"
          value={String(autoLockTimeoutSec)}
          onChange={(value) => void setVaultPreferences({ autoLockTimeoutSec: Number(value) })}
          options={[
            { value: "60", label: "After 1 minute" },
            { value: "300", label: "After 5 minutes" },
            { value: "900", label: "After 15 minutes" },
            { value: "1800", label: "After 30 minutes" },
            { value: "0", label: "Never" },
          ]}
        />
        <Text variant="muted">Lock after inactivity. Backgrounding always locks immediately.</Text>

        <Select
          label="Clipboard Auto-Clear"
          value={String(clipboardClearSec)}
          onChange={(value) => void setVaultPreferences({ clipboardClearSec: Number(value) })}
          options={[
            { value: "15", label: "15 seconds" },
            { value: "20", label: "20 seconds" },
            { value: "25", label: "25 seconds" },
            { value: "30", label: "30 seconds" },
          ]}
        />
        <Text variant="muted">Wipe copied passwords, codes, and recovery keys automatically.</Text>

        <SwitchRow
          label="Prevent Screen Capture"
          description="Blocks screenshots and recording on Android; blocks recording on iOS"
          value={preventScreenCapture}
          onValueChange={(value) => void setVaultPreferences({ preventScreenCapture: value })}
        />
      </HudCard>
    </Screen>
  );
}

const createStyles = (palette: ThemePalette) =>
  StyleSheet.create({
    rowBetween: {
      flexDirection: "row",
      alignItems: "center",
      justifyContent: "space-between",
    },
    loadingState: {
      alignItems: "center",
      justifyContent: "center",
      gap: 10,
      paddingVertical: 20,
    },
    errorBanner: {
      borderWidth: 1,
      borderColor: palette.danger,
      backgroundColor: palette.dangerSurface,
      borderRadius: 10,
      padding: 12,
    },
    errorText: { fontSize: 13, color: palette.danger, fontWeight: "500" },
    wordsGrid: {
      flexDirection: "row",
      flexWrap: "wrap",
      gap: 6,
    },
    wordPill: {
      flexDirection: "row",
      alignItems: "center",
      gap: 4,
      paddingHorizontal: 8,
      paddingVertical: 5,
      borderRadius: 8,
      borderWidth: 1,
      borderColor: palette.border,
      backgroundColor: palette.surfaceAlt,
    },
    wordIdx: { fontSize: 11, color: palette.fgMuted, fontFamily: "Courier" },
    wordText: { fontSize: 12.5, color: palette.fg, fontWeight: "600", fontFamily: "Courier" },
  });
