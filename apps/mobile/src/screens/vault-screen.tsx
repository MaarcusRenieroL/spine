import { Ionicons } from "@expo/vector-icons";
import { zodResolver } from "@hookform/resolvers/zod";
import type { DecryptedVaultItem, VaultSortField } from "@spine/core";
import type { VaultItemType } from "@spine/types";
import * as DocumentPicker from "expo-document-picker";
import * as FileSystem from "expo-file-system";
import { useRouter } from "expo-router";
import { useEffect, useMemo, useState } from "react";
import { Controller, useForm } from "react-hook-form";
import { Pressable, Text as RNText, StyleSheet, View } from "react-native";
import { BOTTOM_DOCK_CLEARANCE } from "../components/bottom-tab-bar";
import { DataToolbar } from "../components/data-toolbar";
import {
  BottomSheet,
  CellText,
  ChipRow,
  type DataColumn,
  DataTable,
  HudCard,
  HudEmpty,
  HudHero,
  ProgressBar,
  type TableDensity,
  type TableSort,
} from "../components/hud";
import {
  ListGroup,
  ListRow,
  Screen,
  SectionLabel,
  SegmentedControl,
  SwitchRow,
} from "../components/primitives";
import { Badge, Button, Card, ErrorBanner, Input, Text } from "../components/ui";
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
import { useXpStore } from "../state/xp-store";
import { MONO_FONT, TABULAR_NUMS, useThemePalette, useThemedStyles } from "../theme/bw";
import { getModuleAccent } from "../theme/module-accents";
import type { ThemePalette } from "../theme/themes";

type VaultTab = "items" | "generator" | "watchtower" | "tools";
type TypeChipFilter = "ALL" | VaultItemType;

const SEVERITY_RANK: Record<"critical" | "warning" | "info", number> = {
  critical: 1,
  warning: 2,
  info: 3,
};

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
  const [watchtowerDensity, setWatchtowerDensity] = useState<TableDensity>("comfortable");
  const [watchtowerSort, setWatchtowerSort] = useState<TableSort>({
    key: "severity",
    dir: "asc",
  });
  const { summary: xpSummary, loadXp } = useXpStore();
  const vaultAccent = getModuleAccent("vault", palette.isDark);

  useEffect(() => {
    void loadXp();
  }, [loadXp]);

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

  const activeTypeChip: TypeChipFilter =
    typeFilters.length === 1 ? (typeFilters[0] ?? "ALL") : "ALL";
  const typeChipOptions: readonly { value: TypeChipFilter; label: string }[] = useMemo(
    () => [{ value: "ALL", label: "All" }, ...VAULT_TYPE_OPTIONS],
    [],
  );

  const handleSelectTypeChip = (next: TypeChipFilter) => {
    if (next === "ALL") {
      for (const t of typeFilters) {
        toggleTypeFilter(t);
      }
      return;
    }
    if (typeFilters.length === 1 && typeFilters[0] === next) {
      toggleTypeFilter(next);
      return;
    }
    for (const t of typeFilters) {
      if (t !== next) toggleTypeFilter(t);
    }
    if (!typeFilters.includes(next)) {
      toggleTypeFilter(next);
    }
  };

  const healthScore = healthReport?.score ?? 100;
  const healthColor =
    healthScore >= 80 ? palette.success : healthScore >= 50 ? palette.warning : palette.danger;

  const sortedFindings = useMemo(() => {
    const list = [...(healthReport?.findings ?? [])];
    list.sort((a, b) => {
      let cmp = 0;
      if (watchtowerSort.key === "item") {
        cmp = a.item_title.localeCompare(b.item_title);
      } else {
        cmp = SEVERITY_RANK[a.severity] - SEVERITY_RANK[b.severity];
      }
      return watchtowerSort.dir === "asc" ? cmp : -cmp;
    });
    return list;
  }, [healthReport?.findings, watchtowerSort]);

  const watchtowerColumns: readonly DataColumn<(typeof sortedFindings)[number]>[] = useMemo(
    () => [
      {
        key: "item",
        label: "Finding",
        sortable: true,
        render: (row) => (
          <View style={{ gap: 2 }}>
            <CellText>{row.item_title}</CellText>
            <CellText muted>{row.message}</CellText>
          </View>
        ),
      },
      {
        key: "severity",
        label: "Severity",
        width: 86,
        align: "right",
        sortable: true,
        render: (row) => (
          <CellText
            mono
            color={
              row.severity === "critical"
                ? palette.danger
                : row.severity === "warning"
                  ? palette.warning
                  : palette.fgMuted
            }
          >
            {row.severity.toUpperCase()}
          </CellText>
        ),
      },
    ],
    [palette.danger, palette.warning, palette.fgMuted],
  );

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
          <HudHero
            kicker={travelMode ? "Zero-Knowledge Vault · Travel Mode" : "Zero-Knowledge Vault"}
            title={`${items.length} ${items.length === 1 ? "Secret" : "Secrets"}`}
            summary={xpSummary}
            accent={vaultAccent.fg}
            right={
              <Pressable
                onPress={lockVault}
                accessibilityLabel="Lock vault"
                hitSlop={8}
                style={[styles.iconBtn, { borderColor: vaultAccent.border }]}
              >
                <Ionicons name="lock-closed-outline" size={18} color={vaultAccent.fg} />
              </Pressable>
            }
            stats={[
              {
                label: "Watchtower",
                value: `${healthScore}/100`,
                color: healthColor,
              },
              {
                label: "Favorites",
                value: `${items.filter((i) => i.is_favorite).length}`,
                color: vaultAccent.fg,
              },
              {
                label: "Alerts",
                value: `${healthReport?.counts.critical ?? 0}`,
                color: (healthReport?.counts.critical ?? 0) > 0 ? palette.danger : palette.fg,
              },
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
                  variant="accent"
                  size="sm"
                  onPress={() => {
                    setEditingItem(null);
                    setEditorOpen(true);
                  }}
                />
              </View>

              <ChipRow<TypeChipFilter>
                options={typeChipOptions}
                value={activeTypeChip}
                onChange={handleSelectTypeChip}
                accent={vaultAccent.fg}
              />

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
                <HudEmpty
                  icon="shield-outline"
                  title="No Vault Items"
                  hint='Tap "+ New Item" to store encrypted logins, TOTP secrets, cards, documents, or Wi-Fi networks locally.'
                  action={
                    <Button
                      label="+ New Item"
                      variant="accent"
                      size="sm"
                      onPress={() => {
                        setEditingItem(null);
                        setEditorOpen(true);
                      }}
                    />
                  }
                />
              ) : (
                <View style={styles.lootList}>
                  {items.map((item) => {
                    const meta = VAULT_TYPE_META[item.item_type];
                    const quick = getQuickCopyValue(item);
                    const isExpired = item.expires_at_ms !== null && item.expires_at_ms <= nowMs;
                    const isRotationDue =
                      item.rotation_due_at_ms !== null && item.rotation_due_at_ms <= nowMs;
                    const railColor = isExpired
                      ? palette.danger
                      : isRotationDue
                        ? palette.warning
                        : vaultAccent.fg;

                    return (
                      <HudCard key={item.id} accent={railColor} onPress={() => setDetailItem(item)}>
                        <View style={styles.lootRow}>
                          <View
                            style={[
                              styles.lootIcon,
                              {
                                backgroundColor: vaultAccent.bg,
                                borderColor: vaultAccent.border,
                              },
                            ]}
                          >
                            <Ionicons name={meta.icon} size={18} color={vaultAccent.fg} />
                          </View>

                          <View style={styles.lootBody}>
                            <View style={styles.lootTitleRow}>
                              <RNText style={styles.lootTitle} numberOfLines={1}>
                                {item.secret.title}
                              </RNText>
                              {item.is_favorite ? (
                                <Ionicons name="star" size={14} color={vaultAccent.fg} />
                              ) : null}
                            </View>
                            <RNText style={styles.lootSubtitle} numberOfLines={1}>
                              {meta.label} · {getVaultItemSubtitle(item)}
                            </RNText>
                            {isExpired || isRotationDue || item.travel_hidden ? (
                              <View style={styles.lootBadges}>
                                {isExpired ? <Badge label="Expired" tone="danger" /> : null}
                                {isRotationDue ? <Badge label="Rotate" tone="warning" /> : null}
                                {item.travel_hidden ? <Badge label="Travel Hidden" /> : null}
                              </View>
                            ) : null}
                          </View>

                          {quick ? (
                            <Pressable
                              onPress={(e) => {
                                e.stopPropagation();
                                handleQuickCopy(item);
                              }}
                              hitSlop={8}
                              style={styles.copyChip}
                            >
                              <Ionicons name="copy-outline" size={12} color={palette.fg} />
                              <RNText style={styles.copyChipText}>Copy</RNText>
                            </Pressable>
                          ) : null}
                          <Ionicons name="chevron-forward" size={16} color={palette.fgSubtle} />
                        </View>
                      </HudCard>
                    );
                  })}
                </View>
              )}
            </>
          ) : null}

          {tab === "generator" ? <VaultGeneratorTab /> : null}

          {tab === "watchtower" ? (
            <View style={styles.sectionStack}>
              <HudCard accent={healthColor}>
                <View style={styles.rowBetween}>
                  <Text variant="subtitle">Vault Health Score</Text>
                  <Badge label={`${healthScore} / 100`} inverted />
                </View>
                <ProgressBar pct={healthScore} color={healthColor} height={10} />
                <Text variant="muted">
                  Local zero-knowledge audit across {healthReport?.totalItems ?? 0} decrypted items.
                </Text>
                <View style={styles.countsRow}>
                  <Badge
                    label={`${healthReport?.counts.critical ?? 0} Critical`}
                    tone={(healthReport?.counts.critical ?? 0) > 0 ? "danger" : "default"}
                  />
                  <Badge
                    label={`${healthReport?.counts.warning ?? 0} Warnings`}
                    tone={(healthReport?.counts.warning ?? 0) > 0 ? "warning" : "default"}
                  />
                  <Badge label={`${healthReport?.counts.info ?? 0} Info`} />
                </View>
              </HudCard>

              <SectionLabel label="Findings" />
              <DataTable
                title="Watchtower Audit"
                rows={sortedFindings}
                columns={watchtowerColumns}
                rowKey={(row) => row.id}
                density={watchtowerDensity}
                onDensityChange={setWatchtowerDensity}
                sort={watchtowerSort}
                onSortChange={setWatchtowerSort}
                emptyLabel="No security issues detected in your Vault."
                onRowPress={(finding) => {
                  const target = items.find((i) => i.id === finding.item_id);
                  if (target) setDetailItem(target);
                }}
              />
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

      <BottomSheet
        visible={unlocked && importOpen}
        tall
        title="Import Logins"
        subtitle="Encrypted locally with your 256-bit DEK."
        onClose={() => setImportOpen(false)}
        footer={
          <>
            <ErrorBanner message={importError} onDismiss={() => setImportError(null)} />
            <Button
              label={saving ? "Importing..." : "Encrypt & Import"}
              variant="accent"
              loading={saving}
              disabled={!importForm.formState.isValid || saving}
              onPress={() => void importForm.handleSubmit(handleImportSubmit)()}
            />
          </>
        }
      >
        <Text variant="muted">
          Import a Bitwarden or 1Password JSON export, or a CSV export from Chrome, Edge, Brave,
          Bitwarden, 1Password, or Dashlane. A JSON array of Spine login objects also works.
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
      </BottomSheet>
    </Screen>
  );
}

const createStyles = (palette: ThemePalette) =>
  StyleSheet.create({
    container: { gap: 14 },
    sectionStack: { gap: 14 },
    headerRight: { flexDirection: "row", alignItems: "center", gap: 8 },
    iconBtn: {
      width: 36,
      height: 36,
      borderRadius: 12,
      borderWidth: 1,
      borderColor: palette.border,
      backgroundColor: palette.bgSecondary,
      alignItems: "center",
      justifyContent: "center",
    },
    itemsHeader: {
      flexDirection: "row",
      alignItems: "center",
      justifyContent: "space-between",
    },
    lootList: { gap: 10 },
    lootRow: { flexDirection: "row", alignItems: "center", gap: 12 },
    lootIcon: {
      width: 38,
      height: 38,
      borderRadius: 12,
      borderWidth: 1,
      alignItems: "center",
      justifyContent: "center",
    },
    lootBody: { flex: 1, gap: 3 },
    lootTitleRow: { flexDirection: "row", alignItems: "center", gap: 6 },
    lootTitle: {
      flexShrink: 1,
      fontSize: 15.5,
      fontWeight: "700",
      letterSpacing: -0.2,
      color: palette.fg,
    },
    lootSubtitle: {
      fontSize: 12.5,
      color: palette.fgMuted,
    },
    lootBadges: { flexDirection: "row", flexWrap: "wrap", gap: 6, marginTop: 2 },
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
      flexDirection: "row",
      alignItems: "center",
      gap: 4,
      paddingHorizontal: 10,
      paddingVertical: 6,
      borderRadius: 999,
      borderWidth: 1,
      borderColor: palette.borderStrong,
      backgroundColor: palette.bgSecondary,
    },
    copyChipText: { fontSize: 11.5, fontWeight: "700", color: palette.fg },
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
  });
