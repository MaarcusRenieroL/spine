import * as Print from "expo-print";
import { useRouter } from "expo-router";
import * as Sharing from "expo-sharing";
import { useMemo, useState } from "react";
import { Text as RNText, StyleSheet, View } from "react-native";
import { NavHeader, Screen, SectionLabel } from "../components/primitives";
import { Button, Card, Input, Text } from "../components/ui";
import {
  buildEmergencyKitHtml,
  buildEmergencyKitText,
  isValidRecoveryWordList,
  normalizeRecoveryWords,
} from "../lib/emergency-kit";
import { useAuthStore } from "../state/auth-store";
import { useVaultKeyStore } from "../state/vault-key-store";
import { BW, MONO_FONT } from "../theme/bw";

export function EmergencyKitScreen() {
  const router = useRouter();
  const { user, serverUrl } = useAuthStore();
  const pendingRecoveryWords = useVaultKeyStore((s) => s.pendingRecoveryWords);

  const [rawWords, setRawWords] = useState(pendingRecoveryWords.join(" "));
  const [busy, setBusy] = useState<"pdf" | "share" | null>(null);
  const [error, setError] = useState<string | null>(null);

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
      if (mode === "share") {
        if (!(await Sharing.isAvailableAsync())) {
          throw new Error("Sharing is not available on this device.");
        }
        await Sharing.shareAsync(uri, {
          mimeType: "application/pdf",
          dialogTitle: "Spine Emergency Kit",
          UTI: "com.adobe.pdf",
        });
      } else {
        await Sharing.shareAsync(uri, {
          mimeType: "application/pdf",
          dialogTitle: "Save Spine Emergency Kit",
          UTI: "com.adobe.pdf",
        });
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not create the Emergency Kit.");
    } finally {
      setBusy(null);
    }
  }

  return (
    <Screen scroll>
      <NavHeader title="Emergency Kit" onBack={() => router.back()} />

      <Card>
        <Text variant="subtitle">What this is</Text>
        <Text variant="muted">
          A printable PDF that records your server address, account email, and recovery steps. Add
          your 24-word Vault Recovery Key only if you keep it somewhere physically safe.
        </Text>
        <Text variant="muted">
          Spine never stores the Recovery Key after you acknowledge it, and the Vault Master
          Password is never included.
        </Text>
      </Card>

      <SectionLabel label="Account" />
      <Card>
        <View style={styles.metaRow}>
          <Text variant="muted">Server</Text>
          <RNText style={styles.mono}>{serverUrl}</RNText>
        </View>
        <View style={styles.metaRow}>
          <Text variant="muted">Account</Text>
          <RNText style={styles.mono}>{user?.email ?? "—"}</RNText>
        </View>
      </Card>

      <SectionLabel label="Recovery Key (optional)" />
      <Card>
        <Text variant="muted">
          Paste the 24 words if you want them printed. Leave this empty to produce a kit without the
          key.
        </Text>
        <Input
          label="24 words, space separated"
          value={rawWords}
          onChangeText={setRawWords}
          placeholder="alpha bravo charlie ..."
          autoCapitalize="none"
          autoCorrect={false}
          multiline
          mono
          error={wordsValid ? undefined : "Enter exactly 24 lowercase words or leave it empty."}
        />
        <Text variant="muted">
          {wordCount} word{wordCount === 1 ? "" : "s"}
        </Text>
      </Card>

      {error ? (
        <View style={styles.errorBanner}>
          <RNText style={styles.errorText}>{error}</RNText>
        </View>
      ) : null}

      <Button
        label={busy === "share" ? "Preparing..." : "Create & Share PDF"}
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
      <Card>
        <RNText style={styles.preview}>{buildEmergencyKitText(input)}</RNText>
      </Card>
    </Screen>
  );
}

const styles = StyleSheet.create({
  metaRow: { gap: 2 },
  mono: { color: BW.fg, fontSize: 13, fontFamily: MONO_FONT },
  preview: {
    color: BW.fg,
    fontSize: 11.5,
    lineHeight: 16,
    fontFamily: MONO_FONT,
    backgroundColor: BW.surfaceAlt,
    borderRadius: 8,
    padding: 10,
  },
  errorBanner: {
    borderWidth: 1,
    borderColor: BW.danger,
    backgroundColor: BW.dangerSurface,
    borderRadius: 10,
    padding: 12,
  },
  errorText: { fontSize: 13, color: BW.danger, fontWeight: "500" },
});
