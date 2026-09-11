import { type DecryptedVaultItem, generatePassword } from "@spine/core";
import type { VaultItemSecret, VaultItemType } from "@spine/types";
import { useEffect, useState } from "react";
import { Modal, Text as RNText, ScrollView, StyleSheet, View } from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import { useVaultStore } from "../../state/vault-store";
import { BW } from "../../theme/bw";
import { NavHeader, SwitchRow } from "../primitives";
import { Button, Input, Select, type SelectOption } from "../ui";
import { VAULT_TYPE_OPTIONS, formatMsToDateInput, parseExpiryDateToMs } from "./vault-metadata";

const ROTATION_OPTIONS: readonly SelectOption<string>[] = [
  { value: "none", label: "None" },
  { value: "30", label: "Every 30 days" },
  { value: "90", label: "Every 90 days" },
  { value: "180", label: "Every 180 days" },
];

const WIFI_SECURITY_OPTIONS: readonly SelectOption<"WPA" | "WEP" | "nopass">[] = [
  { value: "WPA", label: "WPA / WPA2 / WPA3" },
  { value: "WEP", label: "WEP" },
  { value: "nopass", label: "Open (No Password)" },
];

export function VaultItemEditorModal({
  visible,
  editingItem,
  onClose,
}: {
  visible: boolean;
  editingItem: DecryptedVaultItem | null;
  onClose: () => void;
}) {
  const createItem = useVaultStore((s) => s.createItem);
  const updateItem = useVaultStore((s) => s.updateItem);
  const saving = useVaultStore((s) => s.saving);

  const [itemType, setItemType] = useState<VaultItemType>("LOGIN");
  const [title, setTitle] = useState("");
  const [vaultName, setVaultName] = useState("Personal");
  const [tagsText, setTagsText] = useState("");
  const [notes, setNotes] = useState("");
  const [isFavorite, setIsFavorite] = useState(false);
  const [travelHidden, setTravelHidden] = useState(false);
  const [expiryInput, setExpiryInput] = useState("");
  const [rotationDays, setRotationDays] = useState<string>("none");

  // LOGIN
  const [username, setUsername] = useState("");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [urlsText, setUrlsText] = useState("");
  const [totpSecret, setTotpSecret] = useState("");

  // CARD
  const [cardholderName, setCardholderName] = useState("");
  const [cardNumber, setCardNumber] = useState("");
  const [cardBrand, setCardBrand] = useState("");
  const [expMonth, setExpMonth] = useState("");
  const [expYear, setExpYear] = useState("");
  const [cvv, setCvv] = useState("");
  const [pin, setPin] = useState("");

  // BANK_ACCOUNT
  const [bankName, setBankName] = useState("");
  const [accountNumber, setAccountNumber] = useState("");
  const [ifsc, setIfsc] = useState("");
  const [upiId, setUpiId] = useState("");
  const [customerId, setCustomerId] = useState("");

  // IDENTITY
  const [fullName, setFullName] = useState("");
  const [phone, setPhone] = useState("");
  const [address, setAddress] = useState("");
  const [dob, setDob] = useState("");

  // DEV_SECRET
  const [secretKind, setSecretKind] = useState("");
  const [secretValue, setSecretValue] = useState("");
  const [publicKey, setPublicKey] = useState("");
  const [host, setHost] = useState("");

  // WIFI
  const [ssid, setSsid] = useState("");
  const [wifiPassword, setWifiPassword] = useState("");
  const [wifiSecurity, setWifiSecurity] = useState<"WPA" | "WEP" | "nopass">("WPA");

  // DOCUMENT
  const [documentKind, setDocumentKind] = useState("");
  const [documentNumber, setDocumentNumber] = useState("");
  const [issuedDate, setIssuedDate] = useState("");
  const [issuer, setIssuer] = useState("");

  // RECOVERY_CODES
  const [serviceName, setServiceName] = useState("");
  const [recoveryCodesText, setRecoveryCodesText] = useState("");

  // PASSKEY
  const [rpId, setRpId] = useState("");
  const [credentialId, setCredentialId] = useState("");
  const [userHandle, setUserHandle] = useState("");

  const [formError, setFormError] = useState<string | null>(null);

  useEffect(() => {
    if (!visible) return;
    setFormError(null);
    if (!editingItem) {
      setItemType("LOGIN");
      setTitle("");
      setVaultName("Personal");
      setTagsText("");
      setNotes("");
      setIsFavorite(false);
      setTravelHidden(false);
      setExpiryInput("");
      setRotationDays("none");
      setUsername("");
      setEmail("");
      setPassword("");
      setUrlsText("");
      setTotpSecret("");
      setCardholderName("");
      setCardNumber("");
      setCardBrand("");
      setExpMonth("");
      setExpYear("");
      setCvv("");
      setPin("");
      setBankName("");
      setAccountNumber("");
      setIfsc("");
      setUpiId("");
      setCustomerId("");
      setFullName("");
      setPhone("");
      setAddress("");
      setDob("");
      setSecretKind("");
      setSecretValue("");
      setPublicKey("");
      setHost("");
      setSsid("");
      setWifiPassword("");
      setWifiSecurity("WPA");
      setDocumentKind("");
      setDocumentNumber("");
      setIssuedDate("");
      setIssuer("");
      setServiceName("");
      setRecoveryCodesText("");
      setRpId("");
      setCredentialId("");
      setUserHandle("");
      return;
    }

    const s = editingItem.secret;
    setItemType(editingItem.item_type);
    setTitle(s.title);
    setVaultName(s.vault_name ?? "Personal");
    setTagsText(s.tags.join(", "));
    setNotes(s.notes);
    setIsFavorite(editingItem.is_favorite);
    setTravelHidden(editingItem.travel_hidden);
    setExpiryInput(formatMsToDateInput(editingItem.expires_at_ms));
    setRotationDays(s.rotation_interval_days ? String(s.rotation_interval_days) : "none");

    setUsername(s.username ?? "");
    setEmail(s.email ?? "");
    setPassword(s.password ?? "");
    setUrlsText((s.urls ?? []).join(", "));
    setTotpSecret(s.totp_secret ?? "");

    setCardholderName(s.cardholder_name ?? "");
    setCardNumber(s.card_number ?? "");
    setCardBrand(s.card_brand ?? "");
    setExpMonth(s.exp_month ?? "");
    setExpYear(s.exp_year ?? "");
    setCvv(s.cvv ?? "");
    setPin(s.pin ?? "");

    setBankName(s.bank_name ?? "");
    setAccountNumber(s.account_number ?? "");
    setIfsc(s.ifsc ?? "");
    setUpiId(s.upi_id ?? "");
    setCustomerId(s.customer_id ?? "");

    setFullName(s.full_name ?? "");
    setPhone(s.phone ?? "");
    setAddress(s.address ?? "");
    setDob(s.date_of_birth ?? "");

    setSecretKind(s.secret_kind ?? "");
    setSecretValue(s.secret_value ?? "");
    setPublicKey(s.public_key ?? "");
    setHost(s.host ?? "");

    setSsid(s.ssid ?? "");
    setWifiPassword(s.wifi_password ?? "");
    setWifiSecurity(s.wifi_security ?? "WPA");

    setDocumentKind(s.document_kind ?? "");
    setDocumentNumber(s.document_number ?? "");
    setIssuedDate(s.issued_date ?? "");
    setIssuer(s.issuer ?? "");

    setServiceName(s.service_name ?? "");
    setRecoveryCodesText((s.recovery_codes ?? []).map((c) => c.code).join("\n"));

    setRpId(s.rp_id ?? "");
    setCredentialId(s.credential_id ?? "");
    setUserHandle(s.user_handle ?? "");
  }, [visible, editingItem]);

  async function handleSave() {
    if (!title.trim()) {
      setFormError("Title is required.");
      return;
    }

    let expiresAtMs: number | null = null;
    if (expiryInput.trim()) {
      expiresAtMs = parseExpiryDateToMs(expiryInput);
      if (expiresAtMs === null) {
        setFormError("Expiry date must be YYYY-MM-DD.");
        return;
      }
    }

    const tags = tagsText
      .split(",")
      .map((t) => t.trim())
      .filter(Boolean);
    const urls = urlsText
      .split(",")
      .map((u) => u.trim())
      .filter(Boolean);
    const rotationInterval = rotationDays === "none" ? null : Number(rotationDays);
    const recoveryCodes = recoveryCodesText
      .split(/\r?\n/)
      .map((c) => c.trim())
      .filter(Boolean)
      .map((code) => ({ code, used: false }));

    const secret: Partial<VaultItemSecret> & { title: string } = {
      title: title.trim(),
      vault_name: vaultName.trim() || "Personal",
      tags,
      notes: notes.trim(),
      rotation_interval_days: rotationInterval,
      username: username.trim() || undefined,
      email: email.trim() || undefined,
      password: password || undefined,
      urls: urls.length > 0 ? urls : undefined,
      totp_secret: totpSecret.trim() || undefined,
      cardholder_name: cardholderName.trim() || undefined,
      card_number: cardNumber.trim() || undefined,
      card_brand: cardBrand.trim() || undefined,
      exp_month: expMonth.trim() || undefined,
      exp_year: expYear.trim() || undefined,
      cvv: cvv.trim() || undefined,
      pin: pin.trim() || undefined,
      bank_name: bankName.trim() || undefined,
      account_number: accountNumber.trim() || undefined,
      ifsc: ifsc.trim() || undefined,
      upi_id: upiId.trim() || undefined,
      customer_id: customerId.trim() || undefined,
      full_name: fullName.trim() || undefined,
      phone: phone.trim() || undefined,
      address: address.trim() || undefined,
      date_of_birth: dob.trim() || undefined,
      secret_kind: secretKind.trim() || undefined,
      secret_value: secretValue || undefined,
      public_key: publicKey.trim() || undefined,
      host: host.trim() || undefined,
      ssid: ssid.trim() || undefined,
      wifi_password: wifiPassword || undefined,
      wifi_security: wifiSecurity,
      document_kind: documentKind.trim() || undefined,
      document_number: documentNumber.trim() || undefined,
      issued_date: issuedDate.trim() || undefined,
      expiry_date: expiryInput.trim() || undefined,
      issuer: issuer.trim() || undefined,
      service_name: serviceName.trim() || undefined,
      recovery_codes: recoveryCodes.length > 0 ? recoveryCodes : undefined,
      rp_id: rpId.trim() || undefined,
      credential_id: credentialId.trim() || undefined,
      user_handle: userHandle.trim() || undefined,
    };

    const result = editingItem
      ? await updateItem(editingItem.id, {
          item_type: itemType,
          is_favorite: isFavorite,
          travel_hidden: travelHidden,
          expires_at_ms: expiresAtMs,
          secret,
        })
      : await createItem({
          item_type: itemType,
          is_favorite: isFavorite,
          travel_hidden: travelHidden,
          expires_at_ms: expiresAtMs,
          secret,
        });

    if (result) {
      onClose();
    }
  }

  return (
    <Modal
      visible={visible}
      animationType="slide"
      presentationStyle="pageSheet"
      onRequestClose={onClose}
    >
      <SafeAreaView style={styles.safe}>
        <NavHeader
          title={editingItem ? "Edit Vault Item" : "New Vault Item"}
          right={<Button label="Cancel" variant="ghost" size="sm" onPress={onClose} />}
        />
        <ScrollView contentContainerStyle={styles.body} keyboardShouldPersistTaps="handled">
          {formError ? (
            <View style={styles.errorBanner}>
              <RNText style={styles.errorText}>{formError}</RNText>
            </View>
          ) : null}

          <Select
            label="Item Type"
            value={itemType}
            options={VAULT_TYPE_OPTIONS}
            onChange={setItemType}
          />
          <Input
            label="Title"
            value={title}
            onChangeText={setTitle}
            placeholder="e.g. GitHub, HDFC Card, Aadhaar"
          />

          {itemType === "LOGIN" ? (
            <>
              <Input
                label="Username"
                value={username}
                onChangeText={setUsername}
                placeholder="username"
              />
              <Input
                label="Email"
                value={email}
                onChangeText={setEmail}
                placeholder="you@example.com"
                keyboardType="email-address"
              />
              <Input
                label="Password"
                value={password}
                onChangeText={setPassword}
                placeholder="Enter or generate password"
                secureTextEntry
              />
              <Button
                label="Generate Strong Password"
                variant="outline"
                size="sm"
                onPress={() => setPassword(generatePassword({ length: 20 }))}
              />
              <Input
                label="Website URLs (comma-separated)"
                value={urlsText}
                onChangeText={setUrlsText}
                placeholder="https://github.com"
              />
              <Input
                label="TOTP Secret or otpauth:// URI"
                value={totpSecret}
                onChangeText={setTotpSecret}
                placeholder="JBSWY3DPEHPK3PXP or otpauth://totp/..."
                mono
              />
              <Select
                label="Password Rotation Schedule"
                value={rotationDays}
                options={ROTATION_OPTIONS}
                onChange={setRotationDays}
              />
            </>
          ) : null}

          {itemType === "CARD" ? (
            <>
              <Input
                label="Cardholder Name"
                value={cardholderName}
                onChangeText={setCardholderName}
              />
              <Input
                label="Card Number"
                value={cardNumber}
                onChangeText={setCardNumber}
                keyboardType="number-pad"
                mono
              />
              <Input
                label="Brand"
                value={cardBrand}
                onChangeText={setCardBrand}
                placeholder="Visa / Mastercard / RuPay"
              />
              <View style={styles.row}>
                <View style={styles.flex}>
                  <Input
                    label="Exp Month (MM)"
                    value={expMonth}
                    onChangeText={setExpMonth}
                    keyboardType="number-pad"
                  />
                </View>
                <View style={styles.flex}>
                  <Input
                    label="Exp Year (YYYY)"
                    value={expYear}
                    onChangeText={setExpYear}
                    keyboardType="number-pad"
                  />
                </View>
              </View>
              <View style={styles.row}>
                <View style={styles.flex}>
                  <Input
                    label="CVV"
                    value={cvv}
                    onChangeText={setCvv}
                    secureTextEntry
                    keyboardType="number-pad"
                  />
                </View>
                <View style={styles.flex}>
                  <Input
                    label="PIN"
                    value={pin}
                    onChangeText={setPin}
                    secureTextEntry
                    keyboardType="number-pad"
                  />
                </View>
              </View>
            </>
          ) : null}

          {itemType === "BANK_ACCOUNT" ? (
            <>
              <Input
                label="Bank Name"
                value={bankName}
                onChangeText={setBankName}
                placeholder="HDFC / SBI / ICICI"
              />
              <Input
                label="Account Number"
                value={accountNumber}
                onChangeText={setAccountNumber}
                mono
              />
              <Input label="IFSC Code" value={ifsc} onChangeText={setIfsc} mono />
              <Input label="UPI ID" value={upiId} onChangeText={setUpiId} placeholder="name@bank" />
              <Input label="Customer ID" value={customerId} onChangeText={setCustomerId} mono />
            </>
          ) : null}

          {itemType === "IDENTITY" ? (
            <>
              <Input label="Full Name" value={fullName} onChangeText={setFullName} />
              <Input
                label="Email"
                value={email}
                onChangeText={setEmail}
                keyboardType="email-address"
              />
              <Input label="Phone" value={phone} onChangeText={setPhone} keyboardType="phone-pad" />
              <Input label="Date of Birth (YYYY-MM-DD)" value={dob} onChangeText={setDob} />
              <Input label="Address" value={address} onChangeText={setAddress} multiline />
            </>
          ) : null}

          {itemType === "DEV_SECRET" ? (
            <>
              <Input
                label="Kind"
                value={secretKind}
                onChangeText={setSecretKind}
                placeholder="API Key / SSH Key / .env / DB"
              />
              <Input
                label="Host / Environment"
                value={host}
                onChangeText={setHost}
                placeholder="prod-db.internal"
              />
              <Input
                label="Secret Value"
                value={secretValue}
                onChangeText={setSecretValue}
                multiline
                mono
              />
              <Input
                label="Public Key (optional)"
                value={publicKey}
                onChangeText={setPublicKey}
                multiline
                mono
              />
            </>
          ) : null}

          {itemType === "WIFI" ? (
            <>
              <Input label="Network Name (SSID)" value={ssid} onChangeText={setSsid} />
              <Select
                label="Security"
                value={wifiSecurity}
                options={WIFI_SECURITY_OPTIONS}
                onChange={setWifiSecurity}
              />
              {wifiSecurity !== "nopass" ? (
                <Input
                  label="Wi-Fi Password"
                  value={wifiPassword}
                  onChangeText={setWifiPassword}
                  secureTextEntry
                />
              ) : null}
            </>
          ) : null}

          {itemType === "DOCUMENT" ? (
            <>
              <Input
                label="Document Kind"
                value={documentKind}
                onChangeText={setDocumentKind}
                placeholder="Aadhaar / PAN / Passport / DL"
              />
              <Input
                label="Document Number"
                value={documentNumber}
                onChangeText={setDocumentNumber}
                mono
              />
              <Input
                label="Issuer"
                value={issuer}
                onChangeText={setIssuer}
                placeholder="UIDAI / Gov of India"
              />
              <Input
                label="Issued Date (YYYY-MM-DD)"
                value={issuedDate}
                onChangeText={setIssuedDate}
              />
            </>
          ) : null}

          {itemType === "RECOVERY_CODES" ? (
            <>
              <Input label="Service Name" value={serviceName} onChangeText={setServiceName} />
              <Input
                label="Recovery Codes (one per line)"
                value={recoveryCodesText}
                onChangeText={setRecoveryCodesText}
                multiline
                mono
              />
            </>
          ) : null}

          {itemType === "PASSKEY" ? (
            <>
              <Input
                label="Relying Party (Domain)"
                value={rpId}
                onChangeText={setRpId}
                placeholder="github.com"
              />
              <Input label="Username" value={username} onChangeText={setUsername} />
              <Input
                label="Credential ID"
                value={credentialId}
                onChangeText={setCredentialId}
                mono
              />
              <Input label="User Handle" value={userHandle} onChangeText={setUserHandle} mono />
            </>
          ) : null}

          <Input
            label="Expiry Date (YYYY-MM-DD, optional)"
            value={expiryInput}
            onChangeText={setExpiryInput}
            placeholder="2028-12-31"
          />
          <Input
            label="Vault Folder"
            value={vaultName}
            onChangeText={setVaultName}
            placeholder="Personal"
          />
          <Input
            label="Tags (comma-separated)"
            value={tagsText}
            onChangeText={setTagsText}
            placeholder="banking, work"
          />
          <Input
            label="Notes"
            value={notes}
            onChangeText={setNotes}
            multiline
            placeholder="Additional notes..."
          />

          <SwitchRow label="Favorite" value={isFavorite} onValueChange={setIsFavorite} />
          <SwitchRow
            label="Hide in Travel Mode"
            description="Temporarily hide this item when Travel Mode is enabled"
            value={travelHidden}
            onValueChange={setTravelHidden}
          />

          <Button
            label={
              saving ? "Encrypting & Saving..." : editingItem ? "Save Changes" : "Save to Vault"
            }
            loading={saving}
            onPress={() => void handleSave()}
          />
        </ScrollView>
      </SafeAreaView>
    </Modal>
  );
}

const styles = StyleSheet.create({
  safe: { flex: 1, backgroundColor: BW.bg },
  body: { padding: 20, gap: 14, paddingBottom: 40 },
  row: { flexDirection: "row", gap: 10 },
  flex: { flex: 1 },
  errorBanner: {
    borderWidth: 1,
    borderColor: BW.danger,
    backgroundColor: BW.dangerSurface,
    borderRadius: 10,
    padding: 10,
  },
  errorText: { fontSize: 13, color: BW.danger, fontWeight: "500" },
});
