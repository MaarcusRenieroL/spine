import { zodResolver } from "@hookform/resolvers/zod";
import { useRouter } from "expo-router";
import { useEffect } from "react";
import { Controller, useForm } from "react-hook-form";
import { ActivityIndicator, Text as RNText, StyleSheet, View } from "react-native";
import { HudCard } from "../components/hud";
import { NavHeader, Screen } from "../components/primitives";
import { Button, Input, PasswordStrengthInput, Text } from "../components/ui";
import { type VaultChangeMasterValues, vaultChangeMasterSchema } from "../schemas/vault-schemas";
import { useVaultKeyStore } from "../state/vault-key-store";
import { useThemePalette, useThemedStyles } from "../theme/bw";
import { getModuleAccent } from "../theme/module-accents";
import type { ThemePalette } from "../theme/themes";

export function ChangeMasterPasswordScreen() {
  const palette = useThemePalette();
  const vaultAccent = getModuleAccent("vault", palette.isDark).fg;
  const styles = useThemedStyles(createStyles);
  const router = useRouter();
  const { configured, fetching, loading, error, clearError, fetchVaultKeys, changeMasterPassword } =
    useVaultKeyStore();

  const {
    control,
    handleSubmit,
    reset,
    formState: { errors, isValid, touchedFields, isSubmitted },
  } = useForm<VaultChangeMasterValues>({
    resolver: zodResolver(vaultChangeMasterSchema),
    defaultValues: { currentPassword: "", newPassword: "", confirmNewPassword: "" },
    mode: "onTouched",
  });

  useEffect(() => {
    clearError();
    void fetchVaultKeys();
  }, [clearError, fetchVaultKeys]);

  return (
    <Screen
      header={
        <NavHeader
          title="Change Master Password"
          onBack={() => {
            clearError();
            router.back();
          }}
        />
      }
      footer={
        configured ? (
          <Button
            label={loading ? "Updating..." : "Update Master Password"}
            variant="accent"
            loading={loading}
            disabled={!isValid}
            onPress={handleSubmit(async (vals) => {
              clearError();
              const ok = await changeMasterPassword(vals.currentPassword, vals.newPassword);
              if (ok) {
                reset();
                router.back();
              }
            })}
          />
        ) : undefined
      }
    >
      {fetching && !configured ? (
        <HudCard accent={vaultAccent}>
          <View style={styles.loadingState}>
            <ActivityIndicator size="small" color={palette.fg} />
            <Text variant="muted">Loading vault security...</Text>
          </View>
        </HudCard>
      ) : !configured ? (
        <HudCard accent={vaultAccent}>
          <Text variant="subtitle">Vault Master Password Not Set</Text>
          <Text variant="muted">
            Set up your Vault Master Password first to derive your local 256-bit Data Encryption
            Key.
          </Text>
          <Button
            label="Set Up Vault Master Password"
            onPress={() => router.push("/settings/vault")}
          />
        </HudCard>
      ) : (
        <>
          <View style={styles.intro}>
            <Text variant="title">Update master password</Text>
            <Text variant="muted">
              Re-wraps your local 256-bit Data Encryption Key without changing your 24-word Vault
              Recovery Key.
            </Text>
          </View>

          {error ? (
            <View style={styles.errorBanner}>
              <RNText style={styles.errorBannerText}>{error}</RNText>
            </View>
          ) : null}

          <HudCard accent={vaultAccent}>
            <Controller
              control={control}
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
                    touchedFields.currentPassword || isSubmitted
                      ? errors.currentPassword?.message
                      : undefined
                  }
                />
              )}
            />
            <Controller
              control={control}
              name="newPassword"
              render={({ field: { value, onChange, onBlur } }) => (
                <PasswordStrengthInput
                  label="New Master Password"
                  value={value}
                  onChangeText={onChange}
                  onBlur={onBlur}
                  placeholder="New Master Password (8+ chars)"
                  error={
                    touchedFields.newPassword || isSubmitted
                      ? errors.newPassword?.message
                      : undefined
                  }
                />
              )}
            />
            <Controller
              control={control}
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
                    touchedFields.confirmNewPassword || isSubmitted
                      ? errors.confirmNewPassword?.message
                      : undefined
                  }
                />
              )}
            />
          </HudCard>
        </>
      )}
    </Screen>
  );
}

const createStyles = (palette: ThemePalette) =>
  StyleSheet.create({
    intro: { gap: 6, marginBottom: 4 },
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
    errorBannerText: { color: palette.danger, fontSize: 13, fontWeight: "500" },
  });
