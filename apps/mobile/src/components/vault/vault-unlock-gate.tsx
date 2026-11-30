import { zodResolver } from "@hookform/resolvers/zod";
import { useState } from "react";
import { Controller, useForm } from "react-hook-form";
import { ActivityIndicator, Text as RNText, StyleSheet, View } from "react-native";
import { copySensitiveToClipboard } from "../../lib/clipboard";
import {
  type VaultRecoverValues,
  type VaultSetupValues,
  type VaultUnlockValues,
  vaultRecoverSchema,
  vaultSetupSchema,
  vaultUnlockSchema,
} from "../../schemas/vault-schemas";
import { useVaultKeyStore } from "../../state/vault-key-store";
import { useThemePalette, useThemedStyles } from "../../theme/bw";
import type { ThemePalette } from "../../theme/themes";
import { Badge, Button, Card, Input, PasswordStrengthInput, Text } from "../ui";

export function VaultUnlockGate() {
  const palette = useThemePalette();
  const styles = useThemedStyles(createStyles);
  const {
    configurationStatus,
    biometricVaultEnabled,
    pendingRecoveryWords,
    clipboardClearSec,
    fetching,
    loading,
    error,
    clearError,
    fetchVaultKeys,
    setupVaultMasterPassword,
    acknowledgeRecoveryKey,
    unlockWithMasterPassword,
    unlockWithBiometrics,
    recoverWithRecoveryKey,
  } = useVaultKeyStore();

  const [showRecovery, setShowRecovery] = useState(false);
  const [copiedRecovery, setCopiedRecovery] = useState(false);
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

  const handleSetup = setupForm.handleSubmit(async (vals) => {
    clearError();
    setActiveAction("setup");
    try {
      const ok = await setupVaultMasterPassword(vals.masterPassword);
      if (ok) setupForm.reset();
    } finally {
      setActiveAction(null);
    }
  });

  const handleUnlock = unlockForm.handleSubmit(async (vals) => {
    clearError();
    setActiveAction("unlock");
    try {
      const ok = await unlockWithMasterPassword(vals.masterPassword);
      if (ok) unlockForm.reset();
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
    <View style={styles.container}>
      {error ? (
        <View style={styles.errorBanner}>
          <RNText style={styles.errorText}>{error}</RNText>
        </View>
      ) : null}

      {pendingRecoveryWords.length > 0 ? (
        <Card>
          <View style={styles.rowBetween}>
            <Text variant="subtitle">Vault Recovery Key</Text>
            <Badge label="Save Offline" inverted />
          </View>
          <Text variant="muted">
            This 24-word key is the only way to recover your Vault if you forget your Master
            Password. The server never sees it.
          </Text>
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
          <Button label="I Saved My Recovery Key" onPress={() => void acknowledgeRecoveryKey()} />
        </Card>
      ) : fetching && configurationStatus === "unknown" ? (
        <Card>
          <View style={styles.loadingState}>
            <ActivityIndicator size="small" color={palette.fg} />
            <Text variant="muted">Loading zero-knowledge vault...</Text>
          </View>
        </Card>
      ) : configurationStatus === "unknown" ? (
        <Card>
          <Text variant="subtitle">Vault Status Unknown</Text>
          <Text variant="muted">
            Spine could not determine whether this account already has a Vault. Creating a new Vault
            here could orphan existing encrypted items, so setup is disabled until the server
            confirms the current state.
          </Text>
          <Button
            label="Retry Connection"
            loading={fetching}
            onPress={() => void fetchVaultKeys()}
          />
        </Card>
      ) : configurationStatus === "unconfigured" ? (
        <Card>
          <Text variant="subtitle">Set Up Zero-Knowledge Vault</Text>
          <Text variant="muted">
            Create a Vault Master Password separate from your account password. Derives your 256-bit
            DEK locally via Argon2id.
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
        </Card>
      ) : (
        <>
          <Card>
            <View style={styles.rowBetween}>
              <Text variant="subtitle">Vault Locked</Text>
              <Badge label="Zero-Knowledge" />
            </View>
            <Text variant="muted">
              Unlock with your Vault Master Password or biometrics to decrypt passwords, TOTP codes,
              cards, and documents locally.
            </Text>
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
          </Card>

          <Button
            label={showRecovery ? "Hide Recovery" : "Forgot Master Password? Use 24-Word Key"}
            variant="ghost"
            onPress={() => setShowRecovery((v) => !v)}
          />

          {showRecovery ? (
            <Card>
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
            </Card>
          ) : null}
        </>
      )}
    </View>
  );
}

const createStyles = (palette: ThemePalette) =>
  StyleSheet.create({
    container: { gap: 14 },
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
