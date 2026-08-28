import { zodResolver } from "@hookform/resolvers/zod";
import { useEffect, useState } from "react";
import { Controller, useForm } from "react-hook-form";
import { ActivityIndicator, Text as RNText, StyleSheet, View } from "react-native";
import { NavHeader, Screen, SectionLabel, SwitchRow } from "../components/primitives";
import { Badge, Button, Card, Input, PasswordStrengthInput, Text } from "../components/ui";
import { copyToClipboard } from "../lib/clipboard";
import {
  type VaultChangeMasterValues,
  type VaultRecoverValues,
  type VaultSetupValues,
  type VaultUnlockValues,
  vaultChangeMasterSchema,
  vaultRecoverSchema,
  vaultSetupSchema,
  vaultUnlockSchema,
} from "../schemas/vault-schemas";
import { useAuthStore } from "../state/auth-store";
import { useVaultKeyStore } from "../state/vault-key-store";
import { BW } from "../theme/bw";

export function VaultSecurityScreen() {
  const setRoute = useAuthStore((s) => s.setRoute);
  const {
    configured,
    unlocked,
    biometricVaultEnabled,
    pendingRecoveryWords,
    fetching,
    loading,
    error,
    clearError,
    fetchVaultKeys,
    setupVaultMasterPassword,
    acknowledgeRecoveryKey,
    unlockWithMasterPassword,
    unlockWithBiometrics,
    setBiometricVaultEnabled,
    changeMasterPassword,
    recoverWithRecoveryKey,
    lockVault,
  } = useVaultKeyStore();

  const [showRecovery, setShowRecovery] = useState(false);
  const [copiedRecovery, setCopiedRecovery] = useState(false);
  const [activeAction, setActiveAction] = useState<
    "setup" | "unlock" | "biometric" | "recover" | "change" | null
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

  const changeForm = useForm<VaultChangeMasterValues>({
    resolver: zodResolver(vaultChangeMasterSchema),
    defaultValues: { currentPassword: "", newPassword: "", confirmNewPassword: "" },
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

  const handleChangeMaster = changeForm.handleSubmit(async (vals) => {
    clearError();
    setActiveAction("change");
    try {
      const ok = await changeMasterPassword(vals.currentPassword, vals.newPassword);
      if (ok) {
        changeForm.reset();
      }
    } finally {
      setActiveAction(null);
    }
  });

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
          setRoute("settings");
        }}
      />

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
            This 24-word key is the only way to recover your Vault and encrypted journal if you
            forget your Master Password. The server never sees it.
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
            label={copiedRecovery ? "Copied (auto-clears in 30s)" : "Copy 24-Word Key"}
            variant="outline"
            onPress={() => {
              void copyToClipboard(pendingRecoveryWords.join(" "));
              setTimeout(() => {
                void copyToClipboard("");
              }, 30_000);
              setCopiedRecovery(true);
            }}
          />
          <Button label="I Saved My Recovery Key" onPress={acknowledgeRecoveryKey} />
        </Card>
      ) : fetching && !configured ? (
        <Card>
          <View style={styles.loadingState}>
            <ActivityIndicator size="small" color={BW.fg} />
            <Text variant="muted">Loading vault security...</Text>
          </View>
        </Card>
      ) : !configured ? (
        <Card>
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
        </Card>
      ) : !unlocked ? (
        <>
          <Card>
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
      ) : (
        <>
          <Card>
            <View style={styles.rowBetween}>
              <Text variant="subtitle">Vault Unlocked</Text>
              <Badge label="DEK Active" inverted />
            </View>
            <Text variant="muted">
              Your 256-bit DEK is unlocked in memory and wipes automatically when Spine backgrounds.
            </Text>
            <Button label="Lock Vault Now" variant="outline" onPress={lockVault} />
          </Card>

          <SectionLabel label="Biometrics" />
          <Card>
            <SwitchRow
              label="Biometric Vault Unlock"
              description="Store wrapped DEK in device SecureStore"
              value={biometricVaultEnabled}
              onValueChange={(val) => void setBiometricVaultEnabled(val)}
            />
          </Card>

          <SectionLabel label="Change Master Password" />
          <Card>
            <Controller
              control={changeForm.control}
              name="currentPassword"
              render={({ field: { value, onChange, onBlur } }) => (
                <Input
                  label="Current Master Password"
                  value={value}
                  onChangeText={onChange}
                  onBlur={onBlur}
                  placeholder="Current Master Password"
                  secureTextEntry
                  error={
                    changeForm.formState.touchedFields.currentPassword ||
                    changeForm.formState.isSubmitted
                      ? changeForm.formState.errors.currentPassword?.message
                      : undefined
                  }
                />
              )}
            />
            <Controller
              control={changeForm.control}
              name="newPassword"
              render={({ field: { value, onChange, onBlur } }) => (
                <PasswordStrengthInput
                  label="New Master Password"
                  value={value}
                  onChangeText={onChange}
                  onBlur={onBlur}
                  placeholder="New Master Password (8+ chars)"
                  error={
                    changeForm.formState.touchedFields.newPassword ||
                    changeForm.formState.isSubmitted
                      ? changeForm.formState.errors.newPassword?.message
                      : undefined
                  }
                />
              )}
            />
            <Controller
              control={changeForm.control}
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
                    changeForm.formState.touchedFields.confirmNewPassword ||
                    changeForm.formState.isSubmitted
                      ? changeForm.formState.errors.confirmNewPassword?.message
                      : undefined
                  }
                />
              )}
            />
            <Button
              label={activeAction === "change" ? "Updating..." : "Update Master Password"}
              loading={activeAction === "change"}
              disabled={!changeForm.formState.isValid || loading}
              onPress={() => void handleChangeMaster()}
            />
          </Card>
        </>
      )}
    </Screen>
  );
}

const styles = StyleSheet.create({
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
    borderColor: BW.danger,
    backgroundColor: BW.dangerSurface,
    borderRadius: 10,
    padding: 12,
  },
  errorText: { fontSize: 13, color: BW.danger, fontWeight: "500" },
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
    borderColor: BW.border,
    backgroundColor: BW.surfaceAlt,
  },
  wordIdx: { fontSize: 11, color: BW.fgMuted, fontFamily: "Courier" },
  wordText: { fontSize: 12.5, color: BW.fg, fontWeight: "600", fontFamily: "Courier" },
});
