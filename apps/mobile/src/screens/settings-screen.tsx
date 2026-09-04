import { zodResolver } from "@hookform/resolvers/zod";
import { useRouter } from "expo-router";
import { useState } from "react";
import { Controller, useForm } from "react-hook-form";
import {
  ActivityIndicator,
  Modal,
  Pressable,
  Text as RNText,
  StyleSheet,
  View,
} from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import {
  ListGroup,
  ListRow,
  NavHeader,
  Screen,
  SectionLabel,
  SegmentedControl,
  SwitchRow,
} from "../components/primitives";
import { Button, Card, Input, Text } from "../components/ui";
import { type PasswordConfirmValues, passwordConfirmSchema } from "../schemas/auth-schemas";
import { useAuthStore } from "../state/auth-store";
import { useSyncStore } from "../state/sync-store";
import { BW } from "../theme/bw";

export function SettingsScreen() {
  const {
    displayName,
    email,
    serverUrl,
    serverReachable,
    biometricEnabled,
    twoFactorEnabled,
    enabledModules,
    appearanceTheme,
    loading,
    apiError,
    clearError,
    setReturnRouteAfterModules,
    updateSettings,
    deleteAccount,
    signOut,
  } = useAuthStore();
  const router = useRouter();
  const {
    status: syncStatus,
    pendingCount,
    lastSyncedAtMs,
    lastError: syncError,
    syncNow,
  } = useSyncStore();

  const [editingName, setEditingName] = useState(false);
  const [draftName, setDraftName] = useState(displayName);
  const [confirmDelete, setConfirmDelete] = useState(false);

  const {
    control: deleteControl,
    handleSubmit: handleDeleteSubmit,
    reset: resetDeleteForm,
    formState: {
      errors: deleteErrors,
      isValid: isDeleteValid,
      touchedFields: deleteTouched,
      isSubmitted: isDeleteSubmitted,
    },
  } = useForm<PasswordConfirmValues>({
    resolver: zodResolver(passwordConfirmSchema),
    defaultValues: { password: "" },
    mode: "onTouched",
  });

  async function handleSaveName() {
    if (!draftName.trim()) return;
    const ok = await updateSettings({ name: draftName.trim() });
    if (ok) setEditingName(false);
  }

  return (
    <Screen header={<NavHeader title="Settings" onBack={() => router.back()} />}>
      {apiError ? (
        <View style={styles.errorBanner}>
          <RNText style={styles.errorBannerText}>{apiError}</RNText>
        </View>
      ) : null}

      <SectionLabel label="General" />
      <ListGroup>
        <ListRow
          label="Display Name"
          value={displayName || "Owner"}
          chevron
          onPress={() => {
            setDraftName(displayName);
            setEditingName(true);
          }}
        />
        <ListRow label="Email" value={email} />
        <ListRow
          label="Server"
          subtitle={serverReachable ? "Connected" : "Offline"}
          value={serverUrl}
          mono
          isLast
        />
      </ListGroup>

      <SectionLabel label="Offline Sync" />
      <ListGroup>
        <ListRow
          label="Sync Status"
          subtitle={
            syncError
              ? syncError
              : lastSyncedAtMs
                ? `Last synced ${new Date(lastSyncedAtMs).toLocaleTimeString()}`
                : "Not synced yet"
          }
          value={
            syncStatus === "syncing"
              ? "Syncing..."
              : pendingCount > 0
                ? `${pendingCount} pending`
                : "Up to date"
          }
        />
        <ListRow
          label="Sync Now"
          subtitle="Push local outbox & pull server updates"
          chevron
          isLast
          onPress={() => void syncNow()}
        />
      </ListGroup>

      <SectionLabel label="Appearance" />
      <Card>
        <Text variant="muted">Theme Preference</Text>
        <SegmentedControl
          value={appearanceTheme}
          onChange={(theme) => void updateSettings({ appearance_theme: theme })}
          options={[
            { value: "light", label: "Light" },
            { value: "dark", label: "Dark" },
            { value: "system", label: "System" },
          ]}
        />
      </Card>

      <SectionLabel label="Modules" />
      <ListGroup>
        <ListRow
          label="Active Modules"
          subtitle="Choose which modules appear in Spine"
          value={`${enabledModules.length} active`}
          chevron
          isLast
          onPress={() => {
            setReturnRouteAfterModules("settings");
            router.push("/setup/modules");
          }}
        />
      </ListGroup>

      <SectionLabel label="Security" />
      <Card>
        <SwitchRow
          label="Face ID Unlock"
          description="Use biometrics on this device"
          value={biometricEnabled}
          onValueChange={(val) => void updateSettings({ biometric_enabled: val })}
        />
      </Card>
      <ListGroup>
        <ListRow
          label="Two-Factor Auth"
          value={twoFactorEnabled ? "Enabled" : "Off"}
          chevron
          onPress={() => router.push("/settings/two-factor")}
        />
        <ListRow
          label="Vault Master Password"
          subtitle="Zero-knowledge DEK & 24-word recovery"
          chevron
          onPress={() => router.push("/settings/vault")}
        />
        <ListRow
          label="Change Password"
          chevron
          onPress={() => router.push("/settings/password")}
        />
        <ListRow
          label="Change Master Password"
          chevron
          onPress={() => router.push("/settings/master-password")}
        />
        <ListRow
          label="Active Sessions"
          chevron
          isLast
          onPress={() => router.push("/settings/sessions")}
        />
      </ListGroup>

      <View style={styles.actions}>
        <Button label="Sign Out" variant="outline" onPress={() => void signOut()} />
        <Pressable
          onPress={() => setConfirmDelete(true)}
          style={({ pressed }) => [styles.deleteBtn, pressed && styles.deleteBtnPressed]}
        >
          <RNText style={styles.deleteBtnText}>Delete Account</RNText>
        </Pressable>
      </View>

      <Modal visible={editingName} animationType="slide" presentationStyle="pageSheet">
        <SafeAreaView style={styles.modalSafe}>
          <NavHeader
            title="Display Name"
            right={
              <Button
                label="Cancel"
                variant="ghost"
                size="sm"
                onPress={() => setEditingName(false)}
              />
            }
          />
          <View style={styles.modalBody}>
            <Card>
              <Input
                label="Name"
                value={draftName}
                onChangeText={setDraftName}
                placeholder="Your name"
              />
              <Button
                label={loading ? "Saving..." : "Save"}
                loading={loading}
                disabled={!draftName.trim()}
                onPress={() => void handleSaveName()}
              />
            </Card>
          </View>
        </SafeAreaView>
      </Modal>

      <Modal visible={confirmDelete} animationType="slide" presentationStyle="pageSheet">
        <SafeAreaView style={styles.modalSafe}>
          <NavHeader
            title="Delete Account"
            right={
              <Button
                label="Cancel"
                variant="ghost"
                size="sm"
                onPress={() => {
                  clearError();
                  resetDeleteForm({ password: "" });
                  setConfirmDelete(false);
                }}
              />
            }
          />
          <View style={styles.modalBody}>
            <Card>
              <Text variant="subtitle">Delete your Spine account?</Text>
              <Text variant="muted">
                This permanently removes your owner account, sessions, and 2FA configuration from
                the server. Enter your current password to confirm.
              </Text>
              {apiError ? (
                <View style={styles.errorBanner}>
                  <RNText style={styles.errorBannerText}>{apiError}</RNText>
                </View>
              ) : null}
              <Controller
                control={deleteControl}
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
                      deleteTouched.password || isDeleteSubmitted
                        ? deleteErrors.password?.message
                        : undefined
                    }
                  />
                )}
              />
              <Pressable
                disabled={!isDeleteValid || loading}
                onPress={handleDeleteSubmit(async (vals) => {
                  const ok = await deleteAccount(vals.password);
                  if (ok) {
                    resetDeleteForm({ password: "" });
                    setConfirmDelete(false);
                  }
                })}
                style={({ pressed }) => [
                  styles.deleteConfirmBtn,
                  loading && { opacity: 0.75 },
                  !loading && !isDeleteValid && { opacity: 0.45 },
                  pressed && styles.deleteBtnPressed,
                ]}
              >
                {loading ? <ActivityIndicator size="small" color={BW.invertedFg} /> : null}
                <RNText style={styles.deleteConfirmText}>
                  {loading ? "Deleting..." : "Delete Permanently"}
                </RNText>
              </Pressable>
            </Card>
          </View>
        </SafeAreaView>
      </Modal>
    </Screen>
  );
}

const styles = StyleSheet.create({
  errorBanner: {
    backgroundColor: BW.dangerSurface,
    borderWidth: 1,
    borderColor: BW.danger,
    borderRadius: 10,
    padding: 12,
  },
  errorBannerText: { color: BW.danger, fontSize: 13, fontWeight: "500" },
  actions: { marginTop: 8, gap: 10 },
  deleteBtn: {
    height: 48,
    borderRadius: 12,
    borderWidth: 1,
    borderColor: BW.danger,
    backgroundColor: BW.dangerSurface,
    alignItems: "center",
    justifyContent: "center",
  },
  deleteBtnPressed: { opacity: 0.72 },
  deleteBtnText: { color: BW.danger, fontSize: 15, fontWeight: "600" },
  deleteConfirmBtn: {
    height: 48,
    borderRadius: 12,
    backgroundColor: BW.danger,
    flexDirection: "row",
    gap: 8,
    alignItems: "center",
    justifyContent: "center",
  },
  deleteConfirmText: { color: BW.invertedFg, fontSize: 15, fontWeight: "600" },
  modalSafe: { flex: 1, backgroundColor: BW.bg },
  modalBody: { padding: 20, gap: 16 },
});
