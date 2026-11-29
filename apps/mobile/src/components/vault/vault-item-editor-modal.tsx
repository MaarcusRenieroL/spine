import { zodResolver } from "@hookform/resolvers/zod";
import { type DecryptedVaultItem, generatePassword } from "@spine/core";
import type { VaultItemSecret } from "@spine/types";
import * as Clipboard from "expo-clipboard";
import { type ComponentProps, useEffect } from "react";
import { Controller, useForm } from "react-hook-form";
import { Modal, ScrollView, StyleSheet, View } from "react-native";
import {
  type VaultItemEditorValues,
  vaultItemEditorSchema,
} from "../../schemas/vault-item-schemas";
import { useVaultStore } from "../../state/vault-store";
import { useThemedStyles } from "../../theme/bw";
import type { ThemePalette } from "../../theme/themes";
import { ModalSafeArea, NavHeader, SwitchRow } from "../primitives";
import { Button, DatePicker, Input, Select, type SelectOption } from "../ui";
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

function buildDefaultValues(editingItem: DecryptedVaultItem | null): VaultItemEditorValues {
  if (!editingItem) {
    return {
      itemType: "LOGIN",
      title: "",
      vaultName: "Personal",
      tagsText: "",
      notes: "",
      expiryInput: "",
      rotationDays: "none",
      isFavorite: false,
      travelHidden: false,
      username: "",
      email: "",
      password: "",
      urlsText: "",
      totpSecret: "",
      cardholderName: "",
      cardNumber: "",
      cardBrand: "",
      expMonth: "",
      expYear: "",
      cvv: "",
      pin: "",
      bankName: "",
      accountNumber: "",
      ifsc: "",
      upiId: "",
      customerId: "",
      fullName: "",
      phone: "",
      dob: "",
      address: "",
      secretKind: "",
      secretValue: "",
      publicKey: "",
      host: "",
      ssid: "",
      wifiPassword: "",
      wifiSecurity: "WPA",
      documentKind: "",
      documentNumber: "",
      issuedDate: "",
      issuer: "",
      serviceName: "",
      recoveryCodesText: "",
      rpId: "",
      credentialId: "",
      userHandle: "",
    };
  }
  const s = editingItem.secret;
  return {
    itemType: editingItem.item_type,
    title: s.title ?? "",
    vaultName: s.vault_name ?? "Personal",
    tagsText: (s.tags ?? []).join(", "),
    notes: s.notes ?? "",
    isFavorite: editingItem.is_favorite,
    travelHidden: editingItem.travel_hidden,
    expiryInput: editingItem.expires_at_ms
      ? formatMsToDateInput(editingItem.expires_at_ms)
      : (s.expiry_date ?? ""),
    rotationDays: s.rotation_interval_days ? String(s.rotation_interval_days) : "none",
    username: s.username ?? "",
    email: s.email ?? "",
    password: s.password ?? "",
    urlsText: (s.urls ?? []).join(", "),
    totpSecret: s.totp_secret ?? "",
    cardholderName: s.cardholder_name ?? "",
    cardNumber: s.card_number ?? "",
    cardBrand: s.card_brand ?? "",
    expMonth: s.exp_month ?? "",
    expYear: s.exp_year ?? "",
    cvv: s.cvv ?? "",
    pin: s.pin ?? "",
    bankName: s.bank_name ?? "",
    accountNumber: s.account_number ?? "",
    ifsc: s.ifsc ?? "",
    upiId: s.upi_id ?? "",
    customerId: s.customer_id ?? "",
    fullName: s.full_name ?? "",
    phone: s.phone ?? "",
    address: s.address ?? "",
    dob: s.date_of_birth ?? "",
    secretKind: s.secret_kind ?? "",
    secretValue: s.secret_value ?? "",
    publicKey: s.public_key ?? "",
    host: s.host ?? "",
    ssid: s.ssid ?? "",
    wifiPassword: s.wifi_password ?? "",
    wifiSecurity: s.wifi_security ?? "WPA",
    documentKind: s.document_kind ?? "",
    documentNumber: s.document_number ?? "",
    issuedDate: s.issued_date ?? "",
    issuer: s.issuer ?? "",
    serviceName: s.service_name ?? "",
    recoveryCodesText: (s.recovery_codes ?? []).map((c) => c.code).join("\n"),
    rpId: s.rp_id ?? "",
    credentialId: s.credential_id ?? "",
    userHandle: s.user_handle ?? "",
  };
}

type StringFieldName = {
  [K in keyof VaultItemEditorValues]: VaultItemEditorValues[K] extends string ? K : never;
}[keyof VaultItemEditorValues];

export function VaultItemEditorModal({
  visible,
  editingItem,
  onClose,
}: {
  visible: boolean;
  editingItem: DecryptedVaultItem | null;
  onClose: () => void;
}) {
  const styles = useThemedStyles(createStyles);
  const createItem = useVaultStore((s) => s.createItem);
  const updateItem = useVaultStore((s) => s.updateItem);
  const saving = useVaultStore((s) => s.saving);

  const {
    control,
    handleSubmit,
    watch,
    reset,
    setValue,
    setError,
    formState: { errors },
  } = useForm<VaultItemEditorValues>({
    resolver: zodResolver(vaultItemEditorSchema),
    defaultValues: buildDefaultValues(editingItem),
    mode: "onTouched",
  });

  useEffect(() => {
    if (visible) {
      reset(buildDefaultValues(editingItem));
    }
  }, [visible, editingItem, reset]);

  const itemType = watch("itemType");
  const wifiSecurity = watch("wifiSecurity");

  function fieldInput(
    name: StringFieldName,
    label: string,
    extra?: Omit<ComponentProps<typeof Input>, "label" | "value" | "onChangeText" | "error">,
  ) {
    return (
      <Controller
        control={control}
        name={name}
        render={({ field }) => (
          <Input
            label={label}
            value={field.value}
            onChangeText={field.onChange}
            onBlur={field.onBlur}
            error={errors[name]?.message}
            {...extra}
          />
        )}
      />
    );
  }

  async function onSubmit(v: VaultItemEditorValues) {
    let expiresAtMs: number | null = null;
    if (v.expiryInput.trim()) {
      expiresAtMs = parseExpiryDateToMs(v.expiryInput);
      if (expiresAtMs === null) {
        setError("expiryInput", { message: "Expiry date must be YYYY-MM-DD." });
        return;
      }
    }

    const tags = v.tagsText
      .split(",")
      .map((t) => t.trim())
      .filter(Boolean);
    const urls = v.urlsText
      .split(",")
      .map((u) => u.trim())
      .filter(Boolean);
    const rotationInterval = v.rotationDays === "none" ? null : Number(v.rotationDays);
    const recoveryCodes = v.recoveryCodesText
      .split(/\r?\n/)
      .map((c) => c.trim())
      .filter(Boolean)
      .map((code) => ({ code, used: false }));

    const secret: Partial<VaultItemSecret> & { title: string } = {
      title: v.title.trim(),
      vault_name: v.vaultName.trim() || "Personal",
      tags,
      notes: v.notes.trim(),
      rotation_interval_days: rotationInterval,
      username: v.username.trim() || undefined,
      email: v.email.trim() || undefined,
      password: v.password || undefined,
      urls: urls.length > 0 ? urls : undefined,
      totp_secret: v.totpSecret.trim() || undefined,
      cardholder_name: v.cardholderName.trim() || undefined,
      card_number: v.cardNumber.trim() || undefined,
      card_brand: v.cardBrand.trim() || undefined,
      exp_month: v.expMonth.trim() || undefined,
      exp_year: v.expYear.trim() || undefined,
      cvv: v.cvv.trim() || undefined,
      pin: v.pin.trim() || undefined,
      bank_name: v.bankName.trim() || undefined,
      account_number: v.accountNumber.trim() || undefined,
      ifsc: v.ifsc.trim() || undefined,
      upi_id: v.upiId.trim() || undefined,
      customer_id: v.customerId.trim() || undefined,
      full_name: v.fullName.trim() || undefined,
      phone: v.phone.trim() || undefined,
      address: v.address.trim() || undefined,
      date_of_birth: v.dob.trim() || undefined,
      secret_kind: v.secretKind.trim() || undefined,
      secret_value: v.secretValue || undefined,
      public_key: v.publicKey.trim() || undefined,
      host: v.host.trim() || undefined,
      ssid: v.ssid.trim() || undefined,
      wifi_password: v.wifiPassword || undefined,
      wifi_security: v.wifiSecurity,
      document_kind: v.documentKind.trim() || undefined,
      document_number: v.documentNumber.trim() || undefined,
      issued_date: v.issuedDate.trim() || undefined,
      expiry_date: v.expiryInput.trim() || undefined,
      issuer: v.issuer.trim() || undefined,
      service_name: v.serviceName.trim() || undefined,
      recovery_codes: recoveryCodes.length > 0 ? recoveryCodes : undefined,
      rp_id: v.rpId.trim() || undefined,
      credential_id: v.credentialId.trim() || undefined,
      user_handle: v.userHandle.trim() || undefined,
    };

    const result = editingItem
      ? await updateItem(editingItem.id, {
          item_type: v.itemType,
          is_favorite: v.isFavorite,
          travel_hidden: v.travelHidden,
          expires_at_ms: expiresAtMs,
          secret,
        })
      : await createItem({
          item_type: v.itemType,
          is_favorite: v.isFavorite,
          travel_hidden: v.travelHidden,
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
      <ModalSafeArea style={styles.safe}>
        <NavHeader
          title={editingItem ? "Edit Vault Item" : "New Vault Item"}
          right={<Button label="Cancel" variant="ghost" size="sm" onPress={onClose} />}
        />
        <ScrollView contentContainerStyle={styles.body} keyboardShouldPersistTaps="handled">
          <Controller
            control={control}
            name="itemType"
            render={({ field }) => (
              <Select
                label="Item Type"
                value={field.value}
                options={VAULT_TYPE_OPTIONS}
                onChange={field.onChange}
              />
            )}
          />
          {fieldInput("title", "Title", { placeholder: "e.g. GitHub, HDFC Card, Aadhaar" })}

          {itemType === "LOGIN" ? (
            <>
              {fieldInput("username", "Username", { placeholder: "username" })}
              {fieldInput("email", "Email", {
                placeholder: "you@example.com",
                keyboardType: "email-address",
              })}
              {fieldInput("password", "Password", {
                placeholder: "Enter or generate password",
                secureTextEntry: true,
              })}
              <Button
                label="Generate Strong Password"
                variant="outline"
                size="sm"
                onPress={() =>
                  setValue("password", generatePassword({ length: 20 }), { shouldValidate: true })
                }
              />
              {fieldInput("urlsText", "Website URLs (comma-separated)", {
                placeholder: "https://github.com",
              })}
              <View style={[styles.row, { alignItems: "flex-end" }]}>
                <View style={styles.flex}>
                  {fieldInput("totpSecret", "TOTP Secret or otpauth:// URI", {
                    placeholder: "JBSWY3DPEHPK3PXP or otpauth://totp/...",
                    mono: true,
                  })}
                </View>
                <View style={{ paddingBottom: 2 }}>
                  <Button
                    label="Paste"
                    variant="outline"
                    size="sm"
                    onPress={() => {
                      void Clipboard.getStringAsync().then((text) => {
                        const trimmed = text.trim();
                        if (trimmed) setValue("totpSecret", trimmed, { shouldValidate: true });
                      });
                    }}
                  />
                </View>
              </View>
              <Controller
                control={control}
                name="rotationDays"
                render={({ field }) => (
                  <Select
                    label="Password Rotation Schedule"
                    value={field.value}
                    options={ROTATION_OPTIONS}
                    onChange={field.onChange}
                  />
                )}
              />
            </>
          ) : null}

          {itemType === "CARD" ? (
            <>
              {fieldInput("cardholderName", "Cardholder Name")}
              {fieldInput("cardNumber", "Card Number", {
                keyboardType: "number-pad",
                mono: true,
              })}
              {fieldInput("cardBrand", "Brand", { placeholder: "Visa / Mastercard / RuPay" })}
              <View style={styles.row}>
                <View style={styles.flex}>
                  {fieldInput("expMonth", "Exp Month (MM)", { keyboardType: "number-pad" })}
                </View>
                <View style={styles.flex}>
                  {fieldInput("expYear", "Exp Year (YYYY)", { keyboardType: "number-pad" })}
                </View>
              </View>
              <View style={styles.row}>
                <View style={styles.flex}>
                  {fieldInput("cvv", "CVV", {
                    secureTextEntry: true,
                    keyboardType: "number-pad",
                  })}
                </View>
                <View style={styles.flex}>
                  {fieldInput("pin", "PIN", {
                    secureTextEntry: true,
                    keyboardType: "number-pad",
                  })}
                </View>
              </View>
            </>
          ) : null}

          {itemType === "BANK_ACCOUNT" ? (
            <>
              {fieldInput("bankName", "Bank Name", { placeholder: "HDFC / SBI / ICICI" })}
              {fieldInput("accountNumber", "Account Number", { mono: true })}
              {fieldInput("ifsc", "IFSC Code", { mono: true })}
              {fieldInput("upiId", "UPI ID", { placeholder: "name@bank" })}
              {fieldInput("customerId", "Customer ID", { mono: true })}
            </>
          ) : null}

          {itemType === "IDENTITY" ? (
            <>
              {fieldInput("fullName", "Full Name")}
              {fieldInput("email", "Email", { keyboardType: "email-address" })}
              {fieldInput("phone", "Phone", { keyboardType: "phone-pad" })}
              <Controller
                control={control}
                name="dob"
                render={({ field }) => (
                  <DatePicker
                    label="Date of Birth"
                    value={field.value}
                    onChange={field.onChange}
                    clearable
                  />
                )}
              />
              {fieldInput("address", "Address", { multiline: true })}
            </>
          ) : null}

          {itemType === "DEV_SECRET" ? (
            <>
              {fieldInput("secretKind", "Kind", { placeholder: "API Key / SSH Key / .env / DB" })}
              {fieldInput("host", "Host / Environment", { placeholder: "prod-db.internal" })}
              {fieldInput("secretValue", "Secret Value", { multiline: true, mono: true })}
              {fieldInput("publicKey", "Public Key (optional)", { multiline: true, mono: true })}
            </>
          ) : null}

          {itemType === "WIFI" ? (
            <>
              {fieldInput("ssid", "Network Name (SSID)")}
              <Controller
                control={control}
                name="wifiSecurity"
                render={({ field }) => (
                  <Select
                    label="Security"
                    value={field.value}
                    options={WIFI_SECURITY_OPTIONS}
                    onChange={field.onChange}
                  />
                )}
              />
              {wifiSecurity !== "nopass"
                ? fieldInput("wifiPassword", "Wi-Fi Password", { secureTextEntry: true })
                : null}
            </>
          ) : null}

          {itemType === "DOCUMENT" ? (
            <>
              {fieldInput("documentKind", "Document Kind", {
                placeholder: "Aadhaar / PAN / Passport / DL",
              })}
              {fieldInput("documentNumber", "Document Number", { mono: true })}
              {fieldInput("issuer", "Issuer", { placeholder: "UIDAI / Gov of India" })}
              <Controller
                control={control}
                name="issuedDate"
                render={({ field }) => (
                  <DatePicker
                    label="Issued Date"
                    value={field.value}
                    onChange={field.onChange}
                    clearable
                  />
                )}
              />
            </>
          ) : null}

          {itemType === "RECOVERY_CODES" ? (
            <>
              {fieldInput("serviceName", "Service Name")}
              {fieldInput("recoveryCodesText", "Recovery Codes (one per line)", {
                multiline: true,
                mono: true,
              })}
            </>
          ) : null}

          {itemType === "PASSKEY" ? (
            <>
              {fieldInput("rpId", "Relying Party (Domain)", { placeholder: "github.com" })}
              {fieldInput("username", "Username")}
              {fieldInput("credentialId", "Credential ID", { mono: true })}
              {fieldInput("userHandle", "User Handle", { mono: true })}
            </>
          ) : null}

          <Controller
            control={control}
            name="expiryInput"
            render={({ field }) => (
              <DatePicker
                label="Expiry Date (optional)"
                value={field.value}
                onChange={field.onChange}
                clearable
              />
            )}
          />
          {fieldInput("vaultName", "Vault Folder", { placeholder: "Personal" })}
          {fieldInput("tagsText", "Tags (comma-separated)", { placeholder: "banking, work" })}
          {fieldInput("notes", "Notes", { multiline: true, placeholder: "Additional notes..." })}

          <Controller
            control={control}
            name="isFavorite"
            render={({ field }) => (
              <SwitchRow
                bordered
                label="Favorite"
                value={field.value}
                onValueChange={field.onChange}
              />
            )}
          />
          <Controller
            control={control}
            name="travelHidden"
            render={({ field }) => (
              <SwitchRow
                bordered
                label="Hide in Travel Mode"
                description="Temporarily hide this item when Travel Mode is enabled"
                value={field.value}
                onValueChange={field.onChange}
              />
            )}
          />

          <Button
            label={
              saving ? "Encrypting & Saving..." : editingItem ? "Save Changes" : "Save to Vault"
            }
            loading={saving}
            disabled={saving}
            onPress={() => void handleSubmit(onSubmit)()}
          />
        </ScrollView>
      </ModalSafeArea>
    </Modal>
  );
}

const createStyles = (palette: ThemePalette) =>
  StyleSheet.create({
    safe: { flex: 1, backgroundColor: palette.bg },
    body: { padding: 20, gap: 14, paddingBottom: 44 },
    row: { flexDirection: "row", gap: 10 },
    flex: { flex: 1 },
  });
