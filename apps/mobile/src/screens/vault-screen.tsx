import { Ionicons } from "@expo/vector-icons";
import { zodResolver } from "@hookform/resolvers/zod";
import type { DecryptedVaultItem, VaultSortField } from "@spine/core";
import type { VaultItemType } from "@spine/types";
import * as DocumentPicker from "expo-document-picker";
import * as FileSystem from "expo-file-system";
import { useRouter } from "expo-router";
import { useEffect, useState } from "react";
import { Controller, useForm } from "react-hook-form";
import { Modal, Pressable, Text as RNText, ScrollView, StyleSheet, View } from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import { BOTTOM_DOCK_CLEARANCE } from "../components/bottom-tab-bar";
import { DataToolbar } from "../components/data-toolbar";
import {
  ListGroup,
  ListRow,
  NavHeader,
  Screen,
  SectionLabel,
  SegmentedControl,
  SwitchRow,
} from "../components/primitives";
import { Badge, Button, Card, ErrorBanner, HeroBanner, Input, Text } from "../components/ui";
import { VaultGeneratorTab } from "../components/vault/vault-generator-tab";
import { VaultItemDetailModal } from "../components/vault/vault-item-detail-modal";
import { VaultItemEditorModal } from "../components/vault/vault-item-editor-modal";
import {
  VAULT_TYPE_META,
  VAULT_TYPE_OPTIONS,
  getQuickCopyValue,
  getVaultItemSubtitle,
} from "../components/vault/vault-metadata";
import { VaultRecoveryKeyCheckpoint } from "../components/vault/vault-recovery-key-checkpoint";
import { VaultUnlockGate } from "../components/vault/vault-unlock-gate";
import { copySensitiveToClipboard } from "../lib/clipboard";
import type { FacetGroup } from "../lib/table-filter";
import { type VaultImportValues, vaultImportSchema } from "../schemas/app-form-schemas";
import { useVaultKeyStore } from "../state/vault-key-store";
import { useVaultStore } from "../state/vault-store";
import { useThemePalette, useThemedStyles } from "../theme/bw";
import { getModuleAccent } from "../theme/module-accents";
import type { ThemePalette } from "../theme/themes";

type VaultTab = "items" | "generator" | "watchtower" | "tools";

export function VaultScreen() {
  const palette = useThemePalette();
  const styles = useThemedStyles(createStyles);
  const router = useRouter();
  const configured = useVaultKeyStore((s) => s.configured);
  const unlocked = useVaultKeyStore((s) => s.unlocked);
  const pendingRecoveryWords = useVaultKeyStore((s) => s.pendingRecoveryWords);
  const clipboardClearSec = useVaultKeyStore((s) => s.clipboardClearSec);
  const fetchVaultKeys = useVaultKeyStore((s) => s.fetchVaultKeys);
  const lockVault = useVaultKeyStore((s) => s.lockVault);

  const {
    items,
    travelMode,
    searchQuery,
    typeFilters,
    favoritesOnly,
    sortBy,
    sortDir,
    healthReport,
    saving,
    error,
    clearError,
    loadItems,
    setSearchQuery,
    toggleTypeFilter,
    toggleFavoritesOnly,
    setSort,
    resetFilters,
    setTravelMode,
    importLoginsJson,
  } = useVaultStore();

  const [tab, setTab] = useState<VaultTab>("items");
  const [editorOpen, setEditorOpen] = useState(false);
  const [editingItem, setEditingItem] = useState<DecryptedVaultItem | null>(null);
  const [detailItem, setDetailItem] = useState<DecryptedVaultItem | null>(null);
  const [quickCopiedMsg, setQuickCopiedMsg] = useState<string | null>(null);
  const [importOpen, setImportOpen] = useState(false);
  const [importSummary, setImportSummary] = useState<string | null>(null);
  const [importError, setImportError] = useState<string | null>(null);

  const importForm = useForm<VaultImportValues>({
    resolver: zodResolver(vaultImportSchema),
    defaultValues: { importText: "" },
    mode: "onChange",
  });

  useEffect(() => {
    void fetchVaultKeys();
  }, [fetchVaultKeys]);

  useEffect(() => {
    if (unlocked) {
      void loadItems();
    }
  }, [unlocked, loadItems]);

  useEffect(() => {
    return useVaultKeyStore.subscribe((state, previousState) => {
      const locked =
        (previousState.unlocked && !state.unlocked) ||
        (previousState.dek !== null && state.dek === null);
      if (!locked) return;

      // These component-local values contain decrypted plaintext and are not
      // owned by the Vault store. Explicitly discard them at the lock boundary.
      setDetailItem(null);
      setEditingItem(null);
      setEditorOpen(false);
      setImportOpen(false);
      importForm.reset({ importText: "" });
      setImportSummary(null);
      setQuickCopiedMsg(null);
    });
  }, [importForm.reset]);

  const facets: FacetGroup[] = [
    {
      id: "type",
      label: "Item Type",
      options: VAULT_TYPE_OPTIONS,
      selected: typeFilters,
    },
    {
      id: "favorites",
      label: "Filter",
      options: [{ value: "only", label: "Favorites Only" }],
      selected: favoritesOnly ? ["only"] : [],
    },
  ];

  const handleToggleFacet = (groupId: string, value: string) => {
    if (groupId === "type") {
      toggleTypeFilter(value as VaultItemType);
    } else if (groupId === "favorites") {
      toggleFavoritesOnly();
    }
  };

  const handleQuickCopy = (item: DecryptedVaultItem) => {
    const quick = getQuickCopyValue(item);
    if (!quick) return;
    void copySensitiveToClipboard(quick.value);
    setQuickCopiedMsg(
      `${item.secret.title} ${quick.label} copied (auto-clears in ${clipboardClearSec}s)`,
    );
  };

  const handleImportSubmit = async (values: VaultImportValues) => {
    setImportError(null);
    const res = await importLoginsJson(values.importText);
    if (res) {
      setImportSummary(`Imported ${res.imported} login(s), skipped ${res.skipped}.`);
      importForm.reset({ importText: "" });
      setImportOpen(false);
    }
  };

  const handlePickImportFile = async () => {
    setImportError(null);
    try {
      const result = await DocumentPicker.getDocumentAsync({
        type: ["application/json", "text/csv", "text/plain", "text/comma-separated-values"],
        copyToCacheDirectory: true,
        multiple: false,
      });
      if (result.canceled || !result.assets[0]) return;
      const text = await FileSystem.readAsStringAsync(result.assets[0].uri);
      if (!text.trim()) {
        setImportError("That file is empty.");
        return;
      }
      importForm.setValue("importText", text, { shouldValidate: true });
    } catch (err) {
      setImportError(err instanceof Error ? err.message : "Could not read that file.");
    }
  };

  const vaultLoading = useVaultStore((s) => s.loading);
  const nowMs = Date.now();

  return (
    <Screen
      contentStyle={{ paddingBottom: BOTTOM_DOCK_CLEARANCE }}
      refreshing={vaultLoading}
      onRefresh={() => (unlocked ? loadItems() : fetchVaultKeys())}
    >
      {pendingRecoveryWords.length > 0 ? (
        <View style={styles.container}>
          <VaultRecoveryKeyCheckpoint />
        </View>
      ) : !configured || !unlocked ? (
        <VaultUnlockGate />
      ) : (
        <View style={styles.container}>
          <HeroBanner
            kicker={travelMode ? "Zero-Knowledge Vault · Travel Mode" : "Zero-Knowledge Vault"}
            title={`${items.length} ${items.length === 1 ? "Secret" : "Secrets"}`}
            accentColor={getModuleAccent("vault", palette.isDark).fg}
            right={
              <Pressable
                onPress={lockVault}
                accessibilityLabel="Lock vault"
                hitSlop={8}
                style={styles.iconBtn}
              >
                <Ionicons name="lock-closed-outline" size={18} color={palette.fg} />
              </Pressable>
            }
            metrics={[
              { label: "Watchtower", value: `${healthReport?.score ?? 100}/100` },
              { label: "Favorites", value: `${items.filter((i) => i.is_favorite).length}` },
              { label: "Alerts", value: `${healthReport?.counts.critical ?? 0}` },
            ]}
          />

          <SegmentedControl<VaultTab>
            value={tab}
            onChange={setTab}
            options={[
              { value: "items", label: "Items" },
              { value: "generator", label: "Generator" },
              { value: "watchtower", label: "Health" },
              { value: "tools", label: "Tools" },
            ]}
          />

          {error ? (
            <View style={styles.errorBanner}>
              <RNText style={styles.errorText}>{error}</RNText>
            </View>
          ) : null}

          {quickCopiedMsg ? (
            <View style={styles.copiedBanner}>
              <RNText style={styles.copiedText}>{quickCopiedMsg}</RNText>
            </View>
          ) : null}

          {tab === "items" ? (
            <>
              <View style={styles.itemsHeader}>
                <Text variant="subtitle">
                  {items.length} {items.length === 1 ? "Item" : "Items"}
                  {travelMode ? " (Travel Mode)" : ""}
                </Text>
                <Button
                  label="+ New Item"
                  size="sm"
                  onPress={() => {
                    setEditingItem(null);
                    setEditorOpen(true);
                  }}
                />
              </View>

              <DataToolbar<VaultSortField>
                searchQuery={searchQuery}
                onSearchChange={setSearchQuery}
                searchPlaceholder="Search logins, cards, docs, tags..."
                facets={facets}
                onToggleFacet={handleToggleFacet}
                sortField={sortBy}
                sortDir={sortDir}
                sortOptions={[
                  { field: "updated_at_ms", label: "Updated" },
                  { field: "title", label: "Title" },
                  { field: "item_type", label: "Type" },
                ]}
                onSortChange={setSort}
                onResetAll={resetFilters}
              />

              {items.length === 0 ? (
                <Card>
                  <Text variant="subtitle">No Vault Items</Text>
                  <Text variant="muted">
                    Tap &ldquo;+ New Item&rdquo; to store encrypted logins, TOTP secrets, cards,
                    documents, or Wi-Fi networks locally.
                  </Text>
                </Card>
              ) : (
                <ListGroup>
                  {items.map((item, idx) => {
                    const meta = VAULT_TYPE_META[item.item_type];
                    const quick = getQuickCopyValue(item);
                    const isExpired = item.expires_at_ms !== null && item.expires_at_ms <= nowMs;
                    const isRotationDue =
                      item.rotation_due_at_ms !== null && item.rotation_due_at_ms <= nowMs;
                    const statusBadge = isExpired
                      ? "Expired"
                      : isRotationDue
                        ? "Rotate"
                        : item.is_favorite
                          ? "★"
                          : undefined;

                    return (
                      <ListRow
                        key={item.id}
                        label={item.secret.title}
                        subtitle={`${meta.label} · ${getVaultItemSubtitle(item)}`}
                        value={statusBadge}
                        chevron
                        isLast={idx === items.length - 1}
                        onPress={() => setDetailItem(item)}
                        right={
                          quick ? (
                            <Pressable
                              onPress={() => handleQuickCopy(item)}
                              hitSlop={8}
                              style={styles.copyChip}
                            >
                              <RNText style={styles.copyChipText}>Copy</RNText>
                            </Pressable>
                          ) : undefined
                        }
                      />
                    );
                  })}
                </ListGroup>
              )}
            </>
          ) : null}

          {tab === "generator" ? <VaultGeneratorTab /> : null}

          {tab === "watchtower" ? (
            <View style={styles.sectionStack}>
              <Card>
                <View style={styles.rowBetween}>
                  <Text variant="subtitle">Vault Health Score</Text>
                  <Badge label={`${healthReport?.score ?? 100} / 100`} inverted />
                </View>
                <Text variant="muted">
                  Local zero-knowledge audit across {healthReport?.totalItems ?? 0} decrypted items.
                </Text>
                <View style={styles.countsRow}>
                  <Badge label={`${healthReport?.counts.critical ?? 0} Critical`} />
                  <Badge label={`${healthReport?.counts.warning ?? 0} Warnings`} />
                  <Badge label={`${healthReport?.counts.info ?? 0} Info`} />
                </View>
              </Card>

              <SectionLabel label="Findings" />
              {!healthReport || healthReport.findings.length === 0 ? (
                <Card>
                  <Text variant="muted">No security issues detected in your Vault.</Text>
                </Card>
              ) : (
                <ListGroup>
                  {healthReport.findings.map((finding, idx) => (
                    <ListRow
                      key={finding.id}
                      label={finding.item_title}
                      subtitle={finding.message}
                      value={finding.severity.toUpperCase()}
                      chevron
                      isLast={idx === healthReport.findings.length - 1}
                      onPress={() => {
                        const target = items.find((i) => i.id === finding.item_id);
                        if (target) setDetailItem(target);
                      }}
                    />
                  ))}
                </ListGroup>
              )}
            </View>
          ) : null}

          {tab === "tools" ? (
            <View style={styles.sectionStack}>
              {importSummary ? (
                <View style={styles.copiedBanner}>
                  <RNText style={styles.copiedText}>{importSummary}</RNText>
                </View>
              ) : null}

              <SectionLabel label="Protection" />
              <Card>
                <SwitchRow
                  label="Travel Mode"
                  description="Hide items marked 'Hide in Travel Mode' from the Vault list"
                  value={travelMode}
                  onValueChange={(val) => void setTravelMode(val)}
                />
              </Card>

              <SectionLabel label="Key & Access Management" />
              <ListGroup>
                <ListRow
                  label="Vault Key Security & Biometrics"
                  subtitle="Biometric unlock & recovery status"
                  chevron
                  onPress={() => router.push("/settings/vault")}
                />
                <ListRow
                  label="Change Master Password"
                  subtitle="Re-wrap your 256-bit DEK locally"
                  chevron
                  isLast
                  onPress={() => router.push("/settings/master-password")}
                />
              </ListGroup>

              <SectionLabel label="Import & Emergency" />
              <ListGroup>
                <ListRow
                  label="Import Logins"
                  subtitle="Bitwarden, 1Password, Dashlane, or browser CSV/JSON"
                  chevron
                  onPress={() => setImportOpen(true)}
                />
                <ListRow
                  label="Emergency Kit"
                  subtitle="Printable recovery PDF with optional 24-word key"
                  value={configured ? "Ready" : "Pending"}
                  chevron
                  isLast
                  onPress={() => router.push("/emergency-kit")}
                />
              </ListGroup>
            </View>
          ) : null}
        </View>
      )}

      {unlocked ? (
        <VaultItemDetailModal
          item={detailItem}
          onClose={() => setDetailItem(null)}
          onEdit={(item) => {
            setDetailItem(null);
            setEditingItem(item);
            setEditorOpen(true);
          }}
        />
      ) : null}

      {unlocked ? (
        <VaultItemEditorModal
          visible={editorOpen}
          editingItem={editingItem}
          onClose={() => {
            setEditorOpen(false);
            setEditingItem(null);
          }}
        />
      ) : null}

      <Modal
        visible={unlocked && importOpen}
        animationType="slide"
        presentationStyle="pageSheet"
        onRequestClose={() => setImportOpen(false)}
      >
        <SafeAreaView style={styles.modalSafe}>
          <NavHeader
            title="Import Logins"
            right={
              <Button
                label="Cancel"
                variant="ghost"
                size="sm"
                onPress={() => setImportOpen(false)}
              />
            }
          />
          <ScrollView contentContainerStyle={styles.modalBody} keyboardShouldPersistTaps="handled">
            <Text variant="muted">
              Import a Bitwarden or 1Password JSON export, or a CSV export from Chrome, Edge, Brave,
              Bitwarden, 1Password, or Dashlane. A JSON array of Spine login objects also works.
              Everything is encrypted locally with your 256-bit DEK.
            </Text>
            <Button
              label="Choose Export File"
              variant="outline"
              onPress={() => void handlePickImportFile()}
            />
            <Text variant="muted">Or paste the export contents below.</Text>
            <Controller
              control={importForm.control}
              name="importText"
              render={({ field }) => (
                <Input
                  label="JSON or CSV Payload"
                  value={field.value}
                  onChangeText={field.onChange}
                  onBlur={field.onBlur}
                  multiline
                  mono
                  placeholder='{"items":[{"name":"GitHub","login":{"username":"me","password":"..."}}]}'
                  error={importForm.formState.errors.importText?.message}
                />
              )}
            />
            <ErrorBanner message={importError} onDismiss={() => setImportError(null)} />
            <Button
              label={saving ? "Importing..." : "Encrypt & Import"}
              loading={saving}
              disabled={!importForm.formState.isValid || saving}
              onPress={() => void importForm.handleSubmit(handleImportSubmit)()}
            />
          </ScrollView>
        </SafeAreaView>
      </Modal>
    </Screen>
  );
}

const createStyles = (palette: ThemePalette) =>
  StyleSheet.create({
    container: { gap: 14 },
    sectionStack: { gap: 14 },
    headerRight: { flexDirection: "row", alignItems: "center", gap: 8 },
    iconBtn: {
      width: 34,
      height: 34,
      borderRadius: 9,
      borderWidth: 1,
      borderColor: palette.border,
      backgroundColor: palette.surface,
      alignItems: "center",
      justifyContent: "center",
    },
    itemsHeader: {
      flexDirection: "row",
      alignItems: "center",
      justifyContent: "space-between",
    },
    rowBetween: {
      flexDirection: "row",
      alignItems: "center",
      justifyContent: "space-between",
    },
    countsRow: {
      flexDirection: "row",
      flexWrap: "wrap",
      gap: 8,
    },
    copyChip: {
      paddingHorizontal: 10,
      paddingVertical: 5,
      borderRadius: 8,
      borderWidth: 1,
      borderColor: palette.borderStrong,
      backgroundColor: palette.surfaceAlt,
    },
    copyChipText: { fontSize: 12, fontWeight: "600", color: palette.fg },
    errorBanner: {
      borderWidth: 1,
      borderColor: palette.danger,
      backgroundColor: palette.dangerSurface,
      borderRadius: 10,
      padding: 10,
    },
    errorText: { fontSize: 13, color: palette.danger, fontWeight: "500" },
    copiedBanner: {
      borderWidth: 1,
      borderColor: palette.borderStrong,
      backgroundColor: palette.surfaceAlt,
      borderRadius: 10,
      padding: 10,
    },
    copiedText: { fontSize: 12.5, color: palette.fg, fontWeight: "500" },
    modalSafe: { flex: 1, backgroundColor: palette.bg },
    modalBody: { padding: 20, gap: 14 },
  });
