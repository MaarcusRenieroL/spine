import { Ionicons } from "@expo/vector-icons";
import {
  type DecryptedVaultItem,
  buildWifiQrPayload,
  classifyPasswordStrength,
  computeLiveTotp,
  generatePassword,
} from "@spine/core";
import { useEffect, useState } from "react";
import {
  Alert,
  Modal,
  Pressable,
  Text as RNText,
  ScrollView,
  StyleSheet,
  View,
} from "react-native";
import { copySensitiveToClipboard } from "../../lib/clipboard";
import { useVaultStore } from "../../state/vault-store";
import { MONO_FONT, useThemePalette, useThemedStyles } from "../../theme/bw";
import type { ThemePalette } from "../../theme/themes";
import { ListGroup, ListRow, ModalSafeArea, NavHeader, SectionLabel } from "../primitives";
import { Badge, Button, Card, QrCode, Text } from "../ui";
import { VAULT_TYPE_META, formatMsToDateInput } from "./vault-metadata";

function SecretFieldRow({
  label,
  value,
  secret = false,
  mono = false,
  onCopy,
}: {
  label: string;
  value: string;
  secret?: boolean;
  mono?: boolean;
  onCopy: (label: string, val: string) => void;
}) {
  const styles = useThemedStyles(createStyles);
  const palette = useThemePalette();
  const [revealed, setRevealed] = useState(!secret);
  const display = revealed ? value : "•".repeat(Math.min(16, Math.max(8, value.length)));

  return (
    <Card style={styles.fieldCard}>
      <View style={styles.fieldHeader}>
        <Text variant="caption">{label}</Text>
        <View style={styles.fieldActions}>
          {secret ? (
            <Pressable
              onPress={() => setRevealed((v) => !v)}
              hitSlop={6}
              style={[
                styles.fieldPillBtn,
                { borderColor: palette.border, backgroundColor: palette.surfaceAlt },
              ]}
            >
              <Ionicons
                name={revealed ? "eye-off-outline" : "eye-outline"}
                size={13}
                color={palette.fg}
              />
              <RNText style={styles.fieldActionText}>{revealed ? "Hide" : "Show"}</RNText>
            </Pressable>
          ) : null}
          <Pressable
            onPress={() => onCopy(label, value)}
            hitSlop={6}
            style={[
              styles.fieldPillBtn,
              { borderColor: palette.border, backgroundColor: palette.surfaceAlt },
            ]}
          >
            <Ionicons name="copy-outline" size={13} color={palette.fg} />
            <RNText style={styles.fieldActionText}>Copy</RNText>
          </Pressable>
        </View>
      </View>
      <RNText selectable style={[styles.fieldValue, (mono || secret) && styles.mono]}>
        {display}
      </RNText>
    </Card>
  );
}

export function VaultItemDetailModal({
  item,
  onClose,
  onEdit,
}: {
  item: DecryptedVaultItem | null;
  onClose: () => void;
  onEdit: (item: DecryptedVaultItem) => void;
}) {
  const styles = useThemedStyles(createStyles);
  const palette = useThemePalette();
  const historyByItemId = useVaultStore((s) => s.historyByItemId);
  const loadItemHistory = useVaultStore((s) => s.loadItemHistory);
  const rotateItemPassword = useVaultStore((s) => s.rotateItemPassword);
  const toggleFavorite = useVaultStore((s) => s.toggleFavorite);
  const deleteItem = useVaultStore((s) => s.deleteItem);
  const saving = useVaultStore((s) => s.saving);

  const [copiedBanner, setCopiedBanner] = useState<string | null>(null);
  const [confirmDelete, setConfirmDelete] = useState(false);
  const [nowMs, setNowMs] = useState(Date.now());

  useEffect(() => {
    setCopiedBanner(null);
    setConfirmDelete(false);
    if (item) {
      void loadItemHistory(item.id);
    }
  }, [item, loadItemHistory]);

  useEffect(() => {
    if (!item?.secret.totp_secret) return;
    const timer = setInterval(() => setNowMs(Date.now()), 1000);
    return () => clearInterval(timer);
  }, [item?.secret.totp_secret]);

  if (!item) return null;

  const s = item.secret;
  const meta = VAULT_TYPE_META[item.item_type];
  const history = historyByItemId[item.id] ?? [];

  const handleCopy = (label: string, val: string) => {
    void copySensitiveToClipboard(val);
    setCopiedBanner(`${label} copied (auto-clears in 20s)`);
  };

  let totpInfo: { code: string; remainingSecs: number; period: number } | null = null;
  let totpError: string | null = null;
  if (s.totp_secret) {
    try {
      totpInfo = computeLiveTotp(s.totp_secret, nowMs);
    } catch (err) {
      totpError = err instanceof Error ? err.message : "Invalid TOTP secret";
    }
  }

  const wifiQr =
    item.item_type === "WIFI" && s.ssid
      ? buildWifiQrPayload({
          ssid: s.ssid,
          password: s.wifi_password,
          security: s.wifi_security,
          hidden: s.wifi_hidden,
        })
      : null;

  const handleGuidedRotate = async () => {
    const nextPw = generatePassword({ length: 22 });
    const updated = await rotateItemPassword(item.id, nextPw);
    if (updated) {
      void copySensitiveToClipboard(nextPw);
      setCopiedBanner("Rotated & copied new password (auto-clears in 20s)");
    }
  };

  const handleDelete = async () => {
    const ok = await deleteItem(item.id);
    if (ok) onClose();
  };

  return (
    <Modal
      visible={Boolean(item)}
      animationType="slide"
      presentationStyle="pageSheet"
      onRequestClose={onClose}
    >
      <ModalSafeArea style={styles.safe}>
        <NavHeader
          title={s.title}
          onBack={onClose}
          right={
            <View style={{ flexDirection: "row", alignItems: "center", gap: 8 }}>
              <Pressable onPress={() => void toggleFavorite(item.id)} hitSlop={8}>
                <Ionicons
                  name={item.is_favorite ? "star" : "star-outline"}
                  size={20}
                  color={palette.fg}
                />
              </Pressable>
              <Button label="Edit" variant="outline" size="sm" onPress={() => onEdit(item)} />
            </View>
          }
        />
        <ScrollView contentContainerStyle={styles.body}>
          <View style={styles.badges}>
            <Badge label={meta.label} inverted />
            <Badge label={s.vault_name} />
            {item.is_favorite ? <Badge label="Favorite" /> : null}
            {item.travel_hidden ? <Badge label="Travel Hidden" /> : null}
          </View>

          {copiedBanner ? (
            <View style={styles.copiedBanner}>
              <RNText style={styles.copiedText}>{copiedBanner}</RNText>
            </View>
          ) : null}

          {s.username ? (
            <SecretFieldRow label="Username" value={s.username} onCopy={handleCopy} />
          ) : null}
          {s.email ? <SecretFieldRow label="Email" value={s.email} onCopy={handleCopy} /> : null}
          {s.password ? (
            <View style={styles.pwSection}>
              <SecretFieldRow label="Password" value={s.password} secret onCopy={handleCopy} />
              <View style={styles.rowBetween}>
                <Badge label={`${classifyPasswordStrength(s.password).label}`} />
                <Button
                  label={saving ? "Rotating..." : "Rotate Password"}
                  variant="outline"
                  size="sm"
                  loading={saving}
                  onPress={() => void handleGuidedRotate()}
                />
              </View>
            </View>
          ) : null}

          {totpInfo ? (
            <Card>
              <View style={styles.rowBetween}>
                <Text variant="caption">2FA Authenticator (TOTP)</Text>
                <Badge label={`${totpInfo.remainingSecs}s`} inverted />
              </View>
              <View style={styles.rowBetween}>
                <RNText style={styles.totpCode}>
                  {totpInfo.code.slice(0, 3)} {totpInfo.code.slice(3)}
                </RNText>
                <Button
                  label="Copy Code"
                  size="sm"
                  onPress={() => handleCopy("TOTP Code", totpInfo.code)}
                />
              </View>
            </Card>
          ) : totpError ? (
            <Card>
              <Text variant="caption">TOTP Error</Text>
              <Text variant="muted">{totpError}</Text>
            </Card>
          ) : null}

          {s.urls && s.urls.length > 0 ? (
            <SecretFieldRow label="URLs" value={s.urls.join("\n")} onCopy={handleCopy} />
          ) : null}

          {s.cardholder_name ? (
            <SecretFieldRow label="Cardholder" value={s.cardholder_name} onCopy={handleCopy} />
          ) : null}
          {s.card_number ? (
            <SecretFieldRow
              label="Card Number"
              value={s.card_number}
              secret
              mono
              onCopy={handleCopy}
            />
          ) : null}
          {s.exp_month || s.exp_year ? (
            <SecretFieldRow
              label="Expiry"
              value={`${s.exp_month ?? "MM"}/${s.exp_year ?? "YYYY"}`}
              mono
              onCopy={handleCopy}
            />
          ) : null}
          {s.cvv ? (
            <SecretFieldRow label="CVV" value={s.cvv} secret mono onCopy={handleCopy} />
          ) : null}
          {s.pin ? (
            <SecretFieldRow label="PIN" value={s.pin} secret mono onCopy={handleCopy} />
          ) : null}

          {s.bank_name ? (
            <SecretFieldRow label="Bank" value={s.bank_name} onCopy={handleCopy} />
          ) : null}
          {s.account_number ? (
            <SecretFieldRow
              label="Account Number"
              value={s.account_number}
              secret
              mono
              onCopy={handleCopy}
            />
          ) : null}
          {s.ifsc ? <SecretFieldRow label="IFSC" value={s.ifsc} mono onCopy={handleCopy} /> : null}
          {s.upi_id ? <SecretFieldRow label="UPI ID" value={s.upi_id} onCopy={handleCopy} /> : null}
          {s.customer_id ? (
            <SecretFieldRow label="Customer ID" value={s.customer_id} mono onCopy={handleCopy} />
          ) : null}

          {s.full_name ? (
            <SecretFieldRow label="Full Name" value={s.full_name} onCopy={handleCopy} />
          ) : null}
          {s.phone ? <SecretFieldRow label="Phone" value={s.phone} onCopy={handleCopy} /> : null}
          {s.date_of_birth ? (
            <SecretFieldRow label="DOB" value={s.date_of_birth} onCopy={handleCopy} />
          ) : null}
          {s.address ? (
            <SecretFieldRow label="Address" value={s.address} onCopy={handleCopy} />
          ) : null}

          {s.secret_kind ? (
            <SecretFieldRow label="Secret Kind" value={s.secret_kind} onCopy={handleCopy} />
          ) : null}
          {s.host ? <SecretFieldRow label="Host" value={s.host} mono onCopy={handleCopy} /> : null}
          {s.secret_value ? (
            <SecretFieldRow
              label="Secret Value"
              value={s.secret_value}
              secret
              mono
              onCopy={handleCopy}
            />
          ) : null}
          {s.public_key ? (
            <SecretFieldRow label="Public Key" value={s.public_key} mono onCopy={handleCopy} />
          ) : null}

          {s.ssid ? <SecretFieldRow label="SSID" value={s.ssid} onCopy={handleCopy} /> : null}
          {s.wifi_password ? (
            <SecretFieldRow
              label="Wi-Fi Password"
              value={s.wifi_password}
              secret
              onCopy={handleCopy}
            />
          ) : null}
          {wifiQr ? (
            <Card style={styles.qrCard}>
              <Text variant="caption">Share Wi-Fi via QR</Text>
              <QrCode value={wifiQr} size={180} />
            </Card>
          ) : null}

          {s.document_kind ? (
            <SecretFieldRow label="Document Kind" value={s.document_kind} onCopy={handleCopy} />
          ) : null}
          {s.document_number ? (
            <SecretFieldRow
              label="Document Number"
              value={s.document_number}
              secret
              mono
              onCopy={handleCopy}
            />
          ) : null}
          {s.issuer ? <SecretFieldRow label="Issuer" value={s.issuer} onCopy={handleCopy} /> : null}
          {s.issued_date ? (
            <SecretFieldRow label="Issued Date" value={s.issued_date} onCopy={handleCopy} />
          ) : null}

          {s.service_name ? (
            <SecretFieldRow label="Service" value={s.service_name} onCopy={handleCopy} />
          ) : null}
          {s.recovery_codes && s.recovery_codes.length > 0 ? (
            <SecretFieldRow
              label="Recovery Codes"
              value={s.recovery_codes.map((c) => c.code).join("\n")}
              secret
              mono
              onCopy={handleCopy}
            />
          ) : null}

          {s.rp_id ? (
            <SecretFieldRow label="Relying Party" value={s.rp_id} onCopy={handleCopy} />
          ) : null}
          {s.credential_id ? (
            <SecretFieldRow
              label="Credential ID"
              value={s.credential_id}
              mono
              onCopy={handleCopy}
            />
          ) : null}
          {s.user_handle ? (
            <SecretFieldRow label="User Handle" value={s.user_handle} mono onCopy={handleCopy} />
          ) : null}

          {item.expires_at_ms ? (
            <Card>
              <Text variant="caption">Expires</Text>
              <Text variant="default">{formatMsToDateInput(item.expires_at_ms)}</Text>
            </Card>
          ) : null}

          {s.notes ? <SecretFieldRow label="Notes" value={s.notes} onCopy={handleCopy} /> : null}

          {history.length > 0 ? (
            <>
              <SectionLabel label="Password History" />
              <ListGroup>
                {history.map((entry, idx) => {
                  const prev =
                    entry.secret.previous_password ?? entry.secret.previous_secret_value ?? "";
                  return (
                    <ListRow
                      key={entry.id}
                      label={`Previous (${entry.secret.reason})`}
                      subtitle={new Date(entry.changed_at_ms).toLocaleString()}
                      value="Copy"
                      isLast={idx === history.length - 1}
                      onPress={() => handleCopy("Previous Password", prev)}
                    />
                  );
                })}
              </ListGroup>
            </>
          ) : null}

          <View style={styles.footerActions}>
            <Button
              label="Delete Item"
              variant="ghost"
              loading={saving}
              onPress={() => {
                Alert.alert("Delete Vault Item?", `Permanently delete "${s.title}"?`, [
                  { text: "Cancel", style: "cancel" },
                  { text: "Delete", style: "destructive", onPress: () => void handleDelete() },
                ]);
              }}
            />
          </View>
        </ScrollView>
      </ModalSafeArea>
    </Modal>
  );
}

const createStyles = (palette: ThemePalette) =>
  StyleSheet.create({
    safe: { flex: 1, backgroundColor: palette.bg },
    body: { padding: 20, gap: 12, paddingBottom: 40 },
    badges: { flexDirection: "row", flexWrap: "wrap", gap: 6 },
    copiedBanner: {
      backgroundColor: palette.surfaceAlt,
      borderWidth: 1,
      borderColor: palette.borderStrong,
      borderRadius: 10,
      padding: 10,
    },
    copiedText: { fontSize: 12.5, color: palette.fg, fontWeight: "500" },
    fieldCard: { gap: 6, padding: 13 },
    fieldHeader: {
      flexDirection: "row",
      alignItems: "center",
      justifyContent: "space-between",
    },
    fieldActions: { flexDirection: "row", gap: 8 },
    fieldPillBtn: {
      flexDirection: "row",
      alignItems: "center",
      gap: 4,
      paddingHorizontal: 9,
      paddingVertical: 4,
      borderRadius: 999,
      borderWidth: 1,
    },
    fieldActionText: { fontSize: 12, fontWeight: "600", color: palette.fg },
    fieldValue: { fontSize: 14.5, color: palette.fg, lineHeight: 20 },
    mono: { fontFamily: MONO_FONT },
    pwSection: { gap: 8 },
    rowBetween: {
      flexDirection: "row",
      alignItems: "center",
      justifyContent: "space-between",
      gap: 10,
    },
    totpCode: {
      fontFamily: MONO_FONT,
      fontSize: 26,
      fontWeight: "700",
      color: palette.fg,
      letterSpacing: 2,
    },
    qrCard: { alignItems: "center", gap: 12 },
    footerActions: { gap: 10, marginTop: 8 },
  });
