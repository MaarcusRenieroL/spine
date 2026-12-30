import { zodResolver } from "@hookform/resolvers/zod";
import * as Print from "expo-print";
import { useRouter } from "expo-router";
import * as Sharing from "expo-sharing";
import { useMemo, useState } from "react";
import { Controller, useForm } from "react-hook-form";
import { Text as RNText, StyleSheet, View } from "react-native";
import { HudCard } from "../components/hud";
import { NavHeader, Screen, SectionLabel } from "../components/primitives";
import { Button, ErrorBanner, Input, Text } from "../components/ui";
import {
  buildEmergencyKitHtml,
  buildEmergencyKitText,
  isValidRecoveryWordList,
  normalizeRecoveryWords,
} from "../lib/emergency-kit";
import { type EmergencyKitValues, emergencyKitSchema } from "../schemas/app-form-schemas";
import { useAuthStore } from "../state/auth-store";
import { useVaultKeyStore } from "../state/vault-key-store";
import { MONO_FONT, useThemePalette, useThemedStyles } from "../theme/bw";
import { getModuleAccent } from "../theme/module-accents";
import type { ThemePalette } from "../theme/themes";

export function EmergencyKitScreen() {
  const palette = useThemePalette();
  const vaultAccent = getModuleAccent("vault", palette.isDark).fg;
  const styles = useThemedStyles(createStyles);
  const router = useRouter();
  const { user, serverUrl } = useAuthStore();
  const pendingRecoveryWords = useVaultKeyStore((s) => s.pendingRecoveryWords);

  const [busy, setBusy] = useState<"pdf" | "share" | null>(null);
  const [error, setError] = useState<string | null>(null);

  const {
    control,
    watch,
    formState: { errors },
  } = useForm<EmergencyKitValues>({
    resolver: zodResolver(emergencyKitSchema),
    defaultValues: { rawWords: pendingRecoveryWords.join(" ") },
    mode: "onChange",
  });

  const rawWords = watch("rawWords");
  const words = useMemo(() => normalizeRecoveryWords(rawWords), [rawWords]);
  const wordCount = words.length;
  const wordsValid = wordCount === 0 || isValidRecoveryWordList(words);

  const input = {
    accountEmail: user?.email ?? "",
    serverUrl,
    recoveryWords: words,
    generatedAtMs: Date.now(),
  };

  async function handleExport(mode: "pdf" | "share") {
    setError(null);
    setBusy(mode);
    try {
      const html = buildEmergencyKitHtml({ ...input, generatedAtMs: Date.now() });
      const { uri } = await Print.printToFileAsync({ html });
      if (!(await Sharing.isAvailableAsync())) {
        throw new Error("Sharing is not available on this device.");
      }
      await Sharing.shareAsync(uri, {
        mimeType: "application/pdf",
        dialogTitle: mode === "share" ? "Spine Emergency Kit" : "Save Spine Emergency Kit",
        UTI: "com.adobe.pdf",
      });
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not create the Emergency Kit.");
    } finally {
      setBusy(null);
    }
  }

  return (
    <Screen scroll header={<NavHeader title="Emergency Kit" onBack={() => router.back()} />}>
      <HudCard accent={vaultAccent}>
        <Text variant="subtitle">What this is</Text>
        <Text variant="muted">
          A printable PDF that records your server address, account email, and recovery steps. Add
          your 24-word Vault Recovery Key only if you keep it somewhere physically safe.
        </Text>
        <Text variant="muted">
          Spine never stores the Recovery Key after you acknowledge it, and the Vault Master
          Password is never included.
        </Text>
      </HudCard>

      <SectionLabel label="Account" />
      <HudCard accent={vaultAccent}>
        <View style={styles.metaRow}>
          <Text variant="muted">Server</Text>
          <RNText style={styles.mono}>{serverUrl}</RNText>
        </View>
        <View style={styles.metaRow}>
          <Text variant="muted">Account</Text>
          <RNText style={styles.mono}>{user?.email ?? "—"}</RNText>
        </View>
      </HudCard>

      <SectionLabel label="Recovery Key (optional)" />
      <HudCard accent={vaultAccent}>
        <Text variant="muted">
          Paste the 24 words if you want them printed. Leave this empty to produce a kit without the
          key.
        </Text>
        <Controller
          control={control}
          name="rawWords"
          render={({ field }) => (
            <Input
              label="24 words, space separated"
              value={field.value}
              onChangeText={field.onChange}
              onBlur={field.onBlur}
              placeholder="alpha bravo charlie ..."
              autoCapitalize="none"
              autoCorrect={false}
              multiline
              mono
              error={
                errors.rawWords?.message ??
                (wordsValid ? undefined : "Enter exactly 24 lowercase words or leave it empty.")
              }
            />
          )}
        />
        <Text variant="muted">
          {wordCount} word{wordCount === 1 ? "" : "s"}
        </Text>
      </HudCard>

      <ErrorBanner message={error} onDismiss={() => setError(null)} />

      <Button
        label={busy === "share" ? "Preparing..." : "Create & Share PDF"}
        variant="accent"
        loading={busy === "share"}
        disabled={!wordsValid || busy !== null}
        onPress={() => void handleExport("share")}
      />
      <Button
        label={busy === "pdf" ? "Preparing..." : "Save PDF to Device"}
        variant="outline"
        loading={busy === "pdf"}
        disabled={!wordsValid || busy !== null}
        onPress={() => void handleExport("pdf")}
      />

      <SectionLabel label="Preview" />
      <HudCard accent={vaultAccent}>
        <RNText style={styles.preview}>{buildEmergencyKitText(input)}</RNText>
      </HudCard>
    </Screen>
  );
}

const createStyles = (palette: ThemePalette) =>
  StyleSheet.create({
    metaRow: { gap: 2 },
    mono: { color: palette.fg, fontSize: 13, fontFamily: MONO_FONT },
    preview: {
      color: palette.fg,
      fontSize: 11.5,
      lineHeight: 16,
      fontFamily: MONO_FONT,
      backgroundColor: palette.surfaceAlt,
      borderRadius: 8,
      padding: 10,
    },
    errorBanner: {
      borderWidth: 1,
      borderColor: palette.danger,
      backgroundColor: palette.dangerSurface,
      borderRadius: 10,
      padding: 12,
    },
    errorText: { fontSize: 13, color: palette.danger, fontWeight: "500" },
  });
