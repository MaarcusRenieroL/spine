import { useEffect, useState } from "react";
import { Text as RNText, StyleSheet, View } from "react-native";
import { NavHeader, Screen, SectionLabel, SwitchRow } from "../components/primitives";
import { Badge, Button, Card, Input, Text } from "../components/ui";
import { copyToClipboard } from "../lib/clipboard";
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

  const [masterPassword, setMasterPassword] = useState("");
  const [confirmPassword, setConfirmPassword] = useState("");
  const [currentPassword, setCurrentPassword] = useState("");
  const [newPassword, setNewPassword] = useState("");
  const [recoveryInput, setRecoveryInput] = useState("");
  const [showRecovery, setShowRecovery] = useState(false);
  const [localError, setLocalError] = useState<string | null>(null);
  const [copiedRecovery, setCopiedRecovery] = useState(false);

  useEffect(() => {
    void fetchVaultKeys();
  }, [fetchVaultKeys]);

  async function handleSetup() {
    clearError();
    if (masterPassword.length < 8) {
      setLocalError("Master Password must be at least 8 characters");
      return;
    }
    if (masterPassword !== confirmPassword) {
      setLocalError("Master Passwords do not match");
      return;
    }
    setLocalError(null);
    const ok = await setupVaultMasterPassword(masterPassword);
    if (ok) {
      setMasterPassword("");
      setConfirmPassword("");
    }
  }

  async function handleUnlock() {
    clearError();
    if (!masterPassword) {
      setLocalError("Enter your Vault Master Password");
      return;
    }
    setLocalError(null);
    const ok = await unlockWithMasterPassword(masterPassword);
    if (ok) {
      setMasterPassword("");
    }
  }

  async function handleChangeMaster() {
    clearError();
    if (!currentPassword || newPassword.length < 8) {
      setLocalError("Enter current password and a new password (8+ chars)");
      return;
    }
    setLocalError(null);
    const ok = await changeMasterPassword(currentPassword, newPassword);
    if (ok) {
      setCurrentPassword("");
      setNewPassword("");
    }
  }

  async function handleRecover() {
    clearError();
    if (!recoveryInput.trim() || newPassword.length < 8) {
      setLocalError("Enter your 24-word recovery key and a new password (8+ chars)");
      return;
    }
    setLocalError(null);
    const ok = await recoverWithRecoveryKey(recoveryInput, newPassword);
    if (ok) {
      setRecoveryInput("");
      setNewPassword("");
      setShowRecovery(false);
    }
  }

  const displayError = localError ?? error;

  return (
    <Screen>
      <NavHeader
        title="Vault Key Security"
        onBack={() => {
          clearError();
          setRoute("settings");
        }}
      />

      {displayError ? (
        <View style={styles.errorBanner}>
          <RNText style={styles.errorText}>{displayError}</RNText>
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
      ) : !configured ? (
        <Card>
          <Text variant="subtitle">Set Vault Master Password</Text>
          <Text variant="muted">
            Separate from your account password. Derives your local 256-bit Data Encryption Key
            (Argon2id + AES-256-GCM + XChaCha20-Poly1305).
          </Text>
          <Input
            label="Vault Master Password"
            value={masterPassword}
            onChangeText={setMasterPassword}
            placeholder="At least 8 characters"
            secureTextEntry
          />
          <Input
            label="Confirm Master Password"
            value={confirmPassword}
            onChangeText={setConfirmPassword}
            placeholder="Re-enter Master Password"
            secureTextEntry
          />
          <Button
            label={loading ? "Generating Keys..." : "Create Vault Keys"}
            disabled={loading}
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
            <Input
              label="Vault Master Password"
              value={masterPassword}
              onChangeText={setMasterPassword}
              placeholder="Enter Master Password"
              secureTextEntry
              onSubmitEditing={() => void handleUnlock()}
            />
            <Button
              label={loading ? "Unlocking..." : "Unlock Vault"}
              disabled={loading}
              onPress={() => void handleUnlock()}
            />
            {biometricVaultEnabled ? (
              <Button
                label="Unlock with Biometrics"
                variant="outline"
                disabled={loading}
                onPress={() => void unlockWithBiometrics()}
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
              <Input
                label="24-Word Vault Recovery Key"
                value={recoveryInput}
                onChangeText={setRecoveryInput}
                placeholder="Enter 24 words separated by spaces"
                multiline
              />
              <Input
                label="New Vault Master Password"
                value={newPassword}
                onChangeText={setNewPassword}
                placeholder="At least 8 characters"
                secureTextEntry
              />
              <Button
                label={loading ? "Recovering..." : "Recover & Set New Password"}
                disabled={loading}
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
            <Input
              label="Current Master Password"
              value={currentPassword}
              onChangeText={setCurrentPassword}
              placeholder="Current Master Password"
              secureTextEntry
            />
            <Input
              label="New Master Password"
              value={newPassword}
              onChangeText={setNewPassword}
              placeholder="New Master Password (8+ chars)"
              secureTextEntry
            />
            <Button
              label={loading ? "Updating..." : "Update Master Password"}
              disabled={loading}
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
