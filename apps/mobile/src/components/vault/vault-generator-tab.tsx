import {
  classifyPasswordStrength,
  generatePassphrase,
  generatePassword,
  generatePin,
} from "@spine/core";
import { useCallback, useEffect, useState } from "react";
import { Pressable, Text as RNText, StyleSheet, View } from "react-native";
import { copySensitiveToClipboard } from "../../lib/clipboard";
import { useVaultStore } from "../../state/vault-store";
import { MONO_FONT, TABULAR_NUMS, useThemePalette, useThemedStyles } from "../../theme/bw";
import { getModuleAccent } from "../../theme/module-accents";
import type { ThemePalette } from "../../theme/themes";
import { HudCard, ProgressBar } from "../hud";
import { ListGroup, ListRow, SectionLabel, SegmentedControl, SwitchRow } from "../primitives";
import { Badge, Button, Card, Text } from "../ui";

type GeneratorMode = "password" | "passphrase" | "pin";

export function VaultGeneratorTab() {
  const palette = useThemePalette();
  const styles = useThemedStyles(createStyles);
  const vaultAccent = getModuleAccent("vault", palette.isDark);
  const generatorHistory = useVaultStore((s) => s.generatorHistory);
  const recordGeneratedValue = useVaultStore((s) => s.recordGeneratedValue);

  const [mode, setMode] = useState<GeneratorMode>("password");
  const [pwLength, setPwLength] = useState(20);
  const [uppercase, setUppercase] = useState(true);
  const [lowercase, setLowercase] = useState(true);
  const [digits, setDigits] = useState(true);
  const [symbols, setSymbols] = useState(true);
  const [excludeAmbiguous, setExcludeAmbiguous] = useState(false);

  const [wordCount, setWordCount] = useState(5);
  const [capitalize, setCapitalize] = useState(true);
  const [includeNumber, setIncludeNumber] = useState(true);

  const [pinLength, setPinLength] = useState(6);
  const [generated, setGenerated] = useState("");
  const [copiedMsg, setCopiedMsg] = useState<string | null>(null);

  const regenerate = useCallback(
    (saveToHistory = true) => {
      let next = "";
      if (mode === "password") {
        next = generatePassword({
          length: pwLength,
          uppercase,
          lowercase,
          digits,
          symbols,
          excludeAmbiguous,
        });
      } else if (mode === "passphrase") {
        next = generatePassphrase({
          wordCount,
          capitalize,
          includeNumber,
        });
      } else {
        next = generatePin(pinLength);
      }
      setGenerated(next);
      setCopiedMsg(null);
      if (saveToHistory) {
        recordGeneratedValue(mode, next);
      }
    },
    [
      mode,
      pwLength,
      uppercase,
      lowercase,
      digits,
      symbols,
      excludeAmbiguous,
      wordCount,
      capitalize,
      includeNumber,
      pinLength,
      recordGeneratedValue,
    ],
  );

  useEffect(() => {
    regenerate(false);
  }, [regenerate]);

  const strength = classifyPasswordStrength(generated);
  const strengthPct = Math.min(100, Math.round((strength.bits / 128) * 100));
  const strengthColor =
    strengthPct >= 75 ? palette.success : strengthPct >= 45 ? vaultAccent.fg : palette.danger;

  const handleCopy = (val: string) => {
    void copySensitiveToClipboard(val);
    setCopiedMsg("Copied (auto-clears in 20s)");
  };

  return (
    <View style={styles.container}>
      <SegmentedControl<GeneratorMode>
        value={mode}
        onChange={setMode}
        options={[
          { value: "password", label: "Password" },
          { value: "passphrase", label: "Passphrase" },
          { value: "pin", label: "PIN" },
        ]}
      />

      <HudCard accent={vaultAccent.fg}>
        <View style={styles.rowBetween}>
          <Badge label={`${strength.label} (${strength.bits} bits)`} inverted />
          {copiedMsg ? <RNText style={styles.copiedText}>{copiedMsg}</RNText> : null}
        </View>
        <ProgressBar pct={strengthPct} color={strengthColor} height={6} />
        <View style={styles.outputBox}>
          <RNText selectable style={[styles.outputText, TABULAR_NUMS]}>
            {generated}
          </RNText>
        </View>
        <View style={styles.actionRow}>
          <View style={styles.flex}>
            <Button label="Regenerate" variant="outline" onPress={() => regenerate(true)} />
          </View>
          <View style={styles.flex}>
            <Button label="Copy" variant="accent" onPress={() => handleCopy(generated)} />
          </View>
        </View>
      </HudCard>

      {mode === "password" ? (
        <Card>
          <View style={styles.stepperRow}>
            <Text variant="caption">Length: {pwLength}</Text>
            <View style={styles.stepperBtns}>
              <Pressable
                onPress={() => setPwLength((v) => Math.max(8, v - 1))}
                style={styles.stepperBtn}
              >
                <RNText style={styles.stepperBtnText}>-</RNText>
              </Pressable>
              <Pressable
                onPress={() => setPwLength((v) => Math.min(64, v + 1))}
                style={styles.stepperBtn}
              >
                <RNText style={styles.stepperBtnText}>+</RNText>
              </Pressable>
            </View>
          </View>
          <SwitchRow label="Uppercase (A-Z)" value={uppercase} onValueChange={setUppercase} />
          <SwitchRow label="Lowercase (a-z)" value={lowercase} onValueChange={setLowercase} />
          <SwitchRow label="Digits (0-9)" value={digits} onValueChange={setDigits} />
          <SwitchRow label="Symbols (!@#$...)" value={symbols} onValueChange={setSymbols} />
          <SwitchRow
            label="Exclude Ambiguous (I, l, 1, O, 0)"
            value={excludeAmbiguous}
            onValueChange={setExcludeAmbiguous}
          />
        </Card>
      ) : null}

      {mode === "passphrase" ? (
        <Card>
          <View style={styles.stepperRow}>
            <Text variant="caption">Words: {wordCount}</Text>
            <View style={styles.stepperBtns}>
              <Pressable
                onPress={() => setWordCount((v) => Math.max(3, v - 1))}
                style={styles.stepperBtn}
              >
                <RNText style={styles.stepperBtnText}>-</RNText>
              </Pressable>
              <Pressable
                onPress={() => setWordCount((v) => Math.min(10, v + 1))}
                style={styles.stepperBtn}
              >
                <RNText style={styles.stepperBtnText}>+</RNText>
              </Pressable>
            </View>
          </View>
          <SwitchRow label="Capitalize Words" value={capitalize} onValueChange={setCapitalize} />
          <SwitchRow
            label="Include Number"
            value={includeNumber}
            onValueChange={setIncludeNumber}
          />
        </Card>
      ) : null}

      {mode === "pin" ? (
        <Card>
          <View style={styles.stepperRow}>
            <Text variant="caption">PIN Digits: {pinLength}</Text>
            <View style={styles.stepperBtns}>
              <Pressable
                onPress={() => setPinLength((v) => Math.max(4, v - 1))}
                style={styles.stepperBtn}
              >
                <RNText style={styles.stepperBtnText}>-</RNText>
              </Pressable>
              <Pressable
                onPress={() => setPinLength((v) => Math.min(12, v + 1))}
                style={styles.stepperBtn}
              >
                <RNText style={styles.stepperBtnText}>+</RNText>
              </Pressable>
            </View>
          </View>
        </Card>
      ) : null}

      {generatorHistory.length > 0 ? (
        <>
          <SectionLabel label="Recent Generator History" />
          <ListGroup>
            {generatorHistory.map((entry, idx) => (
              <ListRow
                key={entry.id}
                label={entry.value}
                subtitle={`${entry.mode.toUpperCase()} · ${new Date(entry.createdAtMs).toLocaleTimeString()}`}
                value="Copy"
                mono
                isLast={idx === generatorHistory.length - 1}
                onPress={() => handleCopy(entry.value)}
              />
            ))}
          </ListGroup>
        </>
      ) : null}
    </View>
  );
}

const createStyles = (palette: ThemePalette) =>
  StyleSheet.create({
    container: { gap: 14 },
    flex: { flex: 1 },
    rowBetween: {
      flexDirection: "row",
      alignItems: "center",
      justifyContent: "space-between",
    },
    copiedText: { fontSize: 12, color: palette.fgMuted, fontWeight: "500" },
    outputBox: {
      backgroundColor: palette.surfaceAlt,
      borderWidth: 1,
      borderColor: palette.border,
      borderRadius: 10,
      padding: 14,
    },
    outputText: {
      fontFamily: MONO_FONT,
      fontSize: 16,
      color: palette.fg,
      fontWeight: "600",
      lineHeight: 24,
    },
    actionRow: { flexDirection: "row", gap: 10 },
    stepperRow: {
      flexDirection: "row",
      alignItems: "center",
      justifyContent: "space-between",
    },
    stepperBtns: { flexDirection: "row", gap: 8 },
    stepperBtn: {
      width: 34,
      height: 34,
      borderRadius: 8,
      borderWidth: 1,
      borderColor: palette.border,
      backgroundColor: palette.surfaceAlt,
      alignItems: "center",
      justifyContent: "center",
    },
    stepperBtnText: { fontSize: 18, fontWeight: "700", color: palette.fg },
  });
