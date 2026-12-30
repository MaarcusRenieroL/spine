import { Ionicons } from "@expo/vector-icons";
import { zodResolver } from "@hookform/resolvers/zod";
import * as DocumentPicker from "expo-document-picker";
import * as FileSystem from "expo-file-system";
import { useCallback, useEffect, useMemo, useState } from "react";
import { Controller, useForm } from "react-hook-form";
import { Linking, Text as RNText, StyleSheet, View } from "react-native";
import { BOTTOM_DOCK_CLEARANCE } from "../../components/bottom-tab-bar";
import { DataToolbar } from "../../components/data-toolbar";
import {
  FinanceDetailModal,
  type FinanceDetailTarget,
} from "../../components/finance/finance-detail-modal";
import {
  type FinanceEditorInitial,
  FinanceEditorModal,
} from "../../components/finance/finance-editor-modal";
import {
  type GroupedTransaction,
  formatMonthLabel,
  formatPaise,
  formatShortDate,
  groupTransactions,
} from "../../components/finance/finance-metadata";
import { FinanceSplitwiseModal } from "../../components/finance/finance-splitwise-modal";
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
  StatTile,
  type TableDensity,
} from "../../components/hud";
import { Row, Screen, SectionLabel } from "../../components/primitives";
import {
  Badge,
  Button,
  ErrorBanner,
  Input,
  LoadingState,
  Select,
  type SelectOption,
  Text,
} from "../../components/ui";
import type { FacetGroup } from "../../lib/table-filter";
import {
  type FinanceAlertParseValues,
  type FinanceCsvImportValues,
  type FinancePdfImportValues,
  financeAlertParseSchema,
  financeCsvImportSchema,
  financePdfImportSchema,
} from "../../schemas/finance-schemas";
import { useAuthStore } from "../../state/auth-store";
import {
  type BudgetSortField,
  type FinanceAccount,
  type FinanceBudget,
  type TxSortField,
  useFinanceStore,
} from "../../state/finance-store";
import { useSyncStore } from "../../state/sync-store";
import { useXpStore } from "../../state/xp-store";
import { TABULAR_NUMS, useThemePalette, useThemedStyles } from "../../theme/bw";
import { getModuleAccent } from "../../theme/module-accents";
import type { ThemePalette } from "../../theme/themes";

type FinanceTab =
  | "overview"
  | "transactions"
  | "budgets"
  | "cards"
  | "loans"
  | "subscriptions"
  | "ious"
  | "tools";

type ViewMode = "cards" | "table";

const FINANCE_TAB_OPTIONS: readonly { value: FinanceTab; label: string }[] = [
  { value: "overview", label: "Overview" },
  { value: "transactions", label: "Transactions" },
  { value: "budgets", label: "Budgets" },
  { value: "cards", label: "Cards" },
  { value: "loans", label: "Loans" },
  { value: "subscriptions", label: "Subs" },
  { value: "ious", label: "IOUs" },
  { value: "tools", label: "Tools" },
];

const VIEW_MODE_OPTIONS: readonly { value: ViewMode; label: string }[] = [
  { value: "cards", label: "Cards" },
  { value: "table", label: "Table" },
];

const ALERT_SOURCE_OPTIONS: readonly SelectOption<"SMS" | "EMAIL" | "SHORTCUTS">[] = [
  { value: "SMS", label: "Bank / UPI SMS" },
  { value: "EMAIL", label: "Bank Email Alert" },
  { value: "SHORTCUTS", label: "iOS Shortcuts / Other" },
];

export function FinanceScreen() {
  const palette = useThemePalette();
  const styles = useThemedStyles(createStyles);
  const financeAccent = getModuleAccent("finance", palette.isDark);
  const { summary: xpSummary, loadXp } = useXpStore();

  useEffect(() => {
    void loadXp();
  }, [loadXp]);

  const {
    accounts,
    transactions,
    budgets,
    budgetStatuses,
    safeToSpend,
    monthlySummary,
    cashFlow,
    creditCards,
    cardStatuses,
    loans,
    loanStatuses,
    subscriptions,
    subscriptionStatuses,
    rules,
    ious,
    iouSummary,
    txSearchQuery,
    txTypeFilters,
    txStatusFilters,
    txSortBy,
    txSortDir,
    budgetSearchQuery,
    budgetPeriodFilters,
    budgetSortBy,
    budgetSortDir,
    loading,
    saving,
    error,
    loadData,
    clearError,
    setTxSearchQuery,
    toggleTxTypeFilter,
    toggleTxStatusFilter,
    setTxSort,
    resetTxFilters,
    filterPendingTransactions,
    setBudgetSearchQuery,
    toggleBudgetPeriodFilter,
    setBudgetSort,
    resetBudgetFilters,
    importCsvStatement,
    ingestAlertText,
    runAlertCheck,
  } = useFinanceStore();

  const [tab, setTab] = useState<FinanceTab>("overview");
  const [accountViewMode, setAccountViewMode] = useState<ViewMode>("cards");
  const [budgetViewMode, setBudgetViewMode] = useState<ViewMode>("cards");
  const [density, setDensity] = useState<TableDensity>("comfortable");
  const [detailTarget, setDetailTarget] = useState<FinanceDetailTarget | null>(null);
  const [editorInitial, setEditorInitial] = useState<FinanceEditorInitial | null>(null);

  // CSV Import sheet
  const [csvOpen, setCsvOpen] = useState(false);
  const [csvError, setCsvError] = useState<string | null>(null);
  const csvForm = useForm<FinanceCsvImportValues>({
    resolver: zodResolver(financeCsvImportSchema),
    defaultValues: { csvAccountId: "", csvText: "" },
    mode: "onChange",
  });

  // PDF Import sheet
  const [pdfOpen, setPdfOpen] = useState(false);
  const [pdfBase64, setPdfBase64] = useState<string | null>(null);
  const [pdfFileName, setPdfFileName] = useState<string | null>(null);
  const [pdfBusy, setPdfBusy] = useState(false);
  const [pdfError, setPdfError] = useState<string | null>(null);
  const pdfForm = useForm<FinancePdfImportValues>({
    resolver: zodResolver(financePdfImportSchema),
    defaultValues: { pdfAccountId: "", pdfPassword: "" },
    mode: "onChange",
  });

  // Alert Text Ingestion sheet
  const [alertIngestOpen, setAlertIngestOpen] = useState(false);
  const [alertIngestError, setAlertIngestError] = useState<string | null>(null);
  const alertForm = useForm<FinanceAlertParseValues>({
    resolver: zodResolver(financeAlertParseSchema),
    defaultValues: { alertAccountId: "", alertSource: "SMS", alertText: "" },
    mode: "onChange",
  });

  // Tools feedback banner
  const [toolsBanner, setToolsBanner] = useState<string | null>(null);
  const [splitwiseOpen, setSplitwiseOpen] = useState(false);

  // Gmail Auto-Sync status
  const serverUrl = useAuthStore((s) => s.serverUrl);
  const accessToken = useAuthStore((s) => s.tokens?.access_token ?? null);
  const [gmailStatus, setGmailStatus] = useState<{
    configured: boolean;
    connected: boolean;
    email: string | null;
    last_synced_at_ms: number | null;
  } | null>(null);
  const [gmailBusy, setGmailBusy] = useState(false);

  const fetchGmailStatus = useCallback(async () => {
    if (!accessToken || !serverUrl) return;
    try {
      const base = serverUrl.replace(/\/+$/, "");
      const res = await fetch(`${base}/api/v1/finance/gmail/status`, {
        headers: { authorization: `Bearer ${accessToken}` },
      });
      if (res.ok) {
        const data = (await res.json()) as {
          configured: boolean;
          connected: boolean;
          email: string | null;
          last_synced_at_ms: number | null;
        };
        setGmailStatus(data);
      }
    } catch {
      // Offline or server unreachable
    }
  }, [accessToken, serverUrl]);

  useEffect(() => {
    if (tab === "tools") {
      void fetchGmailStatus();
    }
  }, [tab, fetchGmailStatus]);

  useEffect(() => {
    void loadData();
    void useSyncStore.getState().syncNow();
  }, [loadData]);

  useEffect(() => {
    if (accounts.length > 0) {
      if (!csvForm.getValues("csvAccountId")) csvForm.setValue("csvAccountId", accounts[0]!.id);
      if (!alertForm.getValues("alertAccountId"))
        alertForm.setValue("alertAccountId", accounts[0]!.id);
      if (!pdfForm.getValues("pdfAccountId")) pdfForm.setValue("pdfAccountId", accounts[0]!.id);
    }
  }, [accounts, csvForm, alertForm, pdfForm]);

  const accountMap = useMemo(() => new Map(accounts.map((a) => [a.id, a])), [accounts]);
  const accountOptions: SelectOption<string>[] = useMemo(
    () => accounts.map((a) => ({ value: a.id, label: a.payload.name })),
    [accounts],
  );

  const netWorthPaise = useMemo(() => {
    let assets = 0;
    let liabilities = 0;
    for (const acc of accounts) {
      const bal = Number(acc.payload.balance_paise);
      if (acc.payload.type === "ASSET") assets += bal;
      else if (acc.payload.type === "LIABILITY") liabilities += Math.abs(bal);
    }
    return assets - liabilities;
  }, [accounts]);

  const groupedTransactions = useMemo(
    () => groupTransactions(transactions, accountMap),
    [transactions, accountMap],
  );

  const pendingCount = useMemo(
    () => groupedTransactions.filter((t) => t.status === "PENDING").length,
    [groupedTransactions],
  );

  const topCategories = useMemo(() => {
    if (!monthlySummary) return [];
    return Object.entries(monthlySummary.by_category)
      .filter(([, vals]) => vals.expense_paise > 0)
      .sort((a, b) => b[1].expense_paise - a[1].expense_paise)
      .slice(0, 4);
  }, [monthlySummary]);

  const maxCashFlowPaise = useMemo(() => {
    let maxVal = 1;
    for (const m of cashFlow) {
      if (m.total_income_paise > maxVal) maxVal = m.total_income_paise;
      if (m.total_expense_paise > maxVal) maxVal = m.total_expense_paise;
    }
    return maxVal;
  }, [cashFlow]);

  const filteredTransactions = useMemo(() => {
    const q = txSearchQuery.trim().toLowerCase();
    const list = groupedTransactions.filter((tx) => {
      if (txTypeFilters.length > 0 && !txTypeFilters.includes(tx.entryType)) return false;
      if (txStatusFilters.length > 0 && !txStatusFilters.includes(tx.status)) return false;
      if (q) {
        const hay = `${tx.merchantOrNote} ${tx.category} ${tx.accountName}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });

    list.sort((a, b) => {
      let cmp = 0;
      if (txSortBy === "occurred_at_ms") cmp = a.occurredAtMs - b.occurredAtMs;
      else if (txSortBy === "amount_paise")
        cmp = Math.abs(a.displayAmountPaise) - Math.abs(b.displayAmountPaise);
      else cmp = a.merchantOrNote.localeCompare(b.merchantOrNote);
      return txSortDir === "asc" ? cmp : -cmp;
    });
    return list;
  }, [groupedTransactions, txSearchQuery, txTypeFilters, txStatusFilters, txSortBy, txSortDir]);

  const filteredBudgets = useMemo(() => {
    const q = budgetSearchQuery.trim().toLowerCase();
    const list = budgets.filter((b) => {
      if (budgetPeriodFilters.length > 0 && !budgetPeriodFilters.includes(b.payload.period)) {
        return false;
      }
      if (q && !b.payload.category.toLowerCase().includes(q)) return false;
      return true;
    });

    list.sort((a, b) => {
      let cmp = 0;
      if (budgetSortBy === "category") cmp = a.payload.category.localeCompare(b.payload.category);
      else if (budgetSortBy === "amount_paise")
        cmp = a.payload.amount_paise - b.payload.amount_paise;
      else {
        const pctA = budgetStatuses[a.id]?.percentage_used ?? 0;
        const pctB = budgetStatuses[b.id]?.percentage_used ?? 0;
        cmp = pctA - pctB;
      }
      return budgetSortDir === "asc" ? cmp : -cmp;
    });
    return list;
  }, [
    budgets,
    budgetStatuses,
    budgetSearchQuery,
    budgetPeriodFilters,
    budgetSortBy,
    budgetSortDir,
  ]);

  const txColumns = useMemo<DataColumn<GroupedTransaction>[]>(
    () => [
      {
        key: "merchant",
        label: "Merchant",
        sortable: true,
        render: (tx) => (
          <View style={{ gap: 2 }}>
            <CellText strike={tx.status === "VOIDED"}>{tx.merchantOrNote}</CellText>
            <CellText muted>
              {tx.category} · {tx.accountName}
            </CellText>
          </View>
        ),
      },
      {
        key: "occurred_at_ms",
        label: "Date",
        width: 82,
        sortable: true,
        render: (tx) => (
          <View style={{ gap: 2 }}>
            <CellText mono muted>
              {formatShortDate(tx.occurredAtMs).replace(/, \d{4}$/, "")}
            </CellText>
            {tx.status !== "POSTED" ? (
              <CellText mono color={tx.status === "PENDING" ? palette.warning : palette.fgSubtle}>
                {tx.status}
              </CellText>
            ) : null}
          </View>
        ),
      },
      {
        key: "amount_paise",
        label: "Amount",
        width: 102,
        align: "right",
        sortable: true,
        render: (tx) => (
          <CellText
            mono
            strike={tx.status === "VOIDED"}
            color={
              tx.status === "VOIDED"
                ? palette.fgSubtle
                : tx.displayAmountPaise > 0
                  ? financeAccent.fg
                  : palette.fg
            }
          >
            {formatPaise(tx.displayAmountPaise, { showPlus: true })}
          </CellText>
        ),
      },
    ],
    [financeAccent.fg, palette.fg, palette.fgSubtle, palette.warning],
  );

  const accountColumns = useMemo<DataColumn<FinanceAccount>[]>(
    () => [
      {
        key: "name",
        label: "Account",
        render: (acc) => (
          <View style={{ gap: 2 }}>
            <CellText>{acc.payload.name}</CellText>
            <CellText muted>{acc.payload.sub_type.replace(/_/g, " ")}</CellText>
          </View>
        ),
      },
      {
        key: "type",
        label: "Type",
        width: 78,
        render: (acc) => (
          <CellText mono color={acc.payload.type === "ASSET" ? financeAccent.fg : palette.warning}>
            {acc.payload.type}
          </CellText>
        ),
      },
      {
        key: "balance",
        label: "Balance",
        width: 108,
        align: "right",
        render: (acc) => <CellText mono>{formatPaise(acc.payload.balance_paise)}</CellText>,
      },
    ],
    [financeAccent.fg, palette.warning],
  );

  const budgetColumns = useMemo<DataColumn<FinanceBudget>[]>(
    () => [
      {
        key: "category",
        label: "Category",
        sortable: true,
        render: (b) => (
          <View style={{ gap: 2 }}>
            <CellText>{b.payload.category}</CellText>
            <CellText muted>{b.payload.period}</CellText>
          </View>
        ),
      },
      {
        key: "percentage_used",
        label: "Used",
        width: 68,
        align: "right",
        sortable: true,
        render: (b) => {
          const pct = budgetStatuses[b.id]?.percentage_used ?? 0;
          const color =
            pct >= 100
              ? palette.danger
              : pct >= b.payload.alert_threshold_pct
                ? palette.warning
                : financeAccent.fg;
          return (
            <CellText mono color={color}>
              {pct.toFixed(0)}%
            </CellText>
          );
        },
      },
      {
        key: "amount_paise",
        label: "Limit",
        width: 104,
        align: "right",
        sortable: true,
        render: (b) => <CellText mono>{formatPaise(b.payload.amount_paise)}</CellText>,
      },
    ],
    [budgetStatuses, financeAccent.fg, palette.danger, palette.warning],
  );

  const txFacets: FacetGroup[] = [
    {
      id: "type",
      label: "Type",
      options: [
        { value: "EXPENSE", label: "Expense" },
        { value: "INCOME", label: "Income" },
        { value: "TRANSFER", label: "Transfer" },
      ],
      selected: txTypeFilters,
    },
    {
      id: "status",
      label: "Status",
      options: [
        { value: "POSTED", label: "Posted" },
        { value: "PENDING", label: "Pending" },
        { value: "VOIDED", label: "Voided" },
      ],
      selected: txStatusFilters,
    },
  ];

  const budgetFacets: FacetGroup[] = [
    {
      id: "period",
      label: "Period",
      options: [
        { value: "MONTHLY", label: "Monthly" },
        { value: "QUARTERLY", label: "Quarterly" },
        { value: "YEARLY", label: "Yearly" },
      ],
      selected: budgetPeriodFilters,
    },
  ];

  const handlePickCsvFile = async () => {
    setCsvError(null);
    try {
      const result = await DocumentPicker.getDocumentAsync({
        type: ["text/csv", "text/plain", "text/comma-separated-values"],
        copyToCacheDirectory: true,
        multiple: false,
      });
      if (result.canceled || !result.assets[0]) return;
      const text = await FileSystem.readAsStringAsync(result.assets[0].uri);
      if (!text.trim()) {
        setCsvError("That file is empty.");
        return;
      }
      csvForm.setValue("csvText", text, { shouldValidate: true });
    } catch (err) {
      setCsvError(err instanceof Error ? err.message : "Could not read that file.");
    }
  };

  const handleRunCsvImport = async (values: FinanceCsvImportValues) => {
    setCsvError(null);
    const res = await importCsvStatement(values.csvText, values.csvAccountId);
    setToolsBanner(`Imported ${res.imported} transaction(s) as PENDING, skipped ${res.skipped}.`);
    csvForm.reset({ csvAccountId: values.csvAccountId, csvText: "" });
    setCsvOpen(false);
  };

  const handlePickPdfFile = async () => {
    setPdfError(null);
    try {
      const result = await DocumentPicker.getDocumentAsync({
        type: ["application/pdf"],
        copyToCacheDirectory: true,
        multiple: false,
      });
      if (result.canceled || !result.assets[0]) return;
      const b64 = await FileSystem.readAsStringAsync(result.assets[0].uri, {
        encoding: FileSystem.EncodingType.Base64,
      });
      if (!b64) {
        setPdfError("That PDF file is empty.");
        return;
      }
      setPdfBase64(b64);
      setPdfFileName(result.assets[0].name ?? "statement.pdf");
    } catch (err) {
      setPdfError(err instanceof Error ? err.message : "Could not read PDF file.");
    }
  };

  const handleRunPdfImport = async (values: FinancePdfImportValues) => {
    if (!pdfBase64) {
      setPdfError("Choose a PDF statement file first.");
      return;
    }
    if (!serverUrl || !accessToken) {
      setPdfError("Sign in to your Spine server to parse PDF statements.");
      return;
    }
    setPdfBusy(true);
    setPdfError(null);
    try {
      const base = serverUrl.replace(/\/+$/, "");
      const res = await fetch(`${base}/api/v1/finance/import-pdf`, {
        method: "POST",
        headers: {
          "content-type": "application/json",
          authorization: `Bearer ${accessToken}`,
        },
        body: JSON.stringify({
          pdf_base64: pdfBase64,
          account_id: values.pdfAccountId,
          password: values.pdfPassword || undefined,
        }),
      });
      const data = (await res.json()) as {
        imported?: number;
        skipped?: number;
        error?: string;
      };
      if (!res.ok) {
        setPdfError(data.error ?? "PDF import failed.");
        return;
      }
      await useSyncStore.getState().syncNow();
      await loadData();
      setToolsBanner(
        `PDF imported ${data.imported ?? 0} transaction(s) as PENDING, skipped ${data.skipped ?? 0}.`,
      );
      setPdfBase64(null);
      setPdfFileName(null);
      pdfForm.reset({ pdfAccountId: values.pdfAccountId, pdfPassword: "" });
      setPdfOpen(false);
    } catch {
      setPdfError("Could not reach Spine server.");
    } finally {
      setPdfBusy(false);
    }
  };

  const handleRunAlertIngest = async (values: FinanceAlertParseValues) => {
    setAlertIngestError(null);
    const res = await ingestAlertText(values.alertText, values.alertAccountId, values.alertSource);
    if (!res.ok) {
      setAlertIngestError(res.error ?? "Failed to parse alert message.");
      return;
    }
    setToolsBanner(
      `Ingested ${res.parsed?.entry_type ?? "transaction"} (${formatPaise(res.parsed?.amount_paise ?? 0)}) as PENDING.`,
    );
    alertForm.reset({
      alertAccountId: values.alertAccountId,
      alertSource: values.alertSource,
      alertText: "",
    });
    setAlertIngestOpen(false);
  };

  return (
    <Screen
      contentStyle={{ paddingBottom: BOTTOM_DOCK_CLEARANCE }}
      refreshing={loading}
      onRefresh={loadData}
    >
      <View style={styles.container}>
        <HudHero
          kicker="FINANCE · TREASURY"
          title={formatPaise(netWorthPaise)}
          summary={xpSummary}
          accent={financeAccent.fg}
          right={
            <Badge
              label={
                monthlySummary
                  ? `${formatPaise(monthlySummary.net_paise, { showPlus: true })} mo`
                  : "INR"
              }
              inverted
            />
          }
          stats={[
            {
              label: "Safe / Day",
              value: formatPaise(safeToSpend?.daily_safe_to_spend_paise ?? 0),
              color: financeAccent.fg,
            },
            {
              label: "Budget Left",
              value: formatPaise(safeToSpend?.total_remaining_paise ?? 0),
            },
            {
              label: "Pending",
              value: String(pendingCount),
              color: pendingCount > 0 ? palette.warning : palette.fg,
            },
          ]}
        />

        <ChipRow<FinanceTab>
          options={FINANCE_TAB_OPTIONS}
          value={tab}
          onChange={setTab}
          accent={financeAccent.fg}
        />

        <ErrorBanner message={error} onRetry={() => void loadData()} onDismiss={clearError} />

        {loading && accounts.length === 0 ? <LoadingState label="Loading finance..." /> : null}

        {tab === "overview" ? (
          <>
            {pendingCount > 0 ? (
              <HudCard accent={palette.warning}>
                <View style={styles.rowBetween}>
                  <View style={styles.flex}>
                    <Text variant="subtitle">
                      {pendingCount} Pending {pendingCount === 1 ? "Transaction" : "Transactions"}
                    </Text>
                    <Text variant="muted">Review & post imported or ingested entries.</Text>
                  </View>
                  <Button
                    label="Triage"
                    size="sm"
                    variant="accent"
                    onPress={() => {
                      filterPendingTransactions();
                      setTab("transactions");
                    }}
                  />
                </View>
              </HudCard>
            ) : null}

            <Button
              label="+ Record Transaction"
              variant="accent"
              onPress={() => setEditorInitial({ kind: "transaction", txKind: "EXPENSE" })}
            />

            <View style={styles.itemsHeader}>
              <SectionLabel label="Accounts" />
              <View style={styles.headerRight}>
                {accounts.length > 0 ? (
                  <ChipRow<ViewMode>
                    options={VIEW_MODE_OPTIONS}
                    value={accountViewMode}
                    onChange={setAccountViewMode}
                    accent={financeAccent.fg}
                  />
                ) : null}
                <Button
                  label="+ Account"
                  size="sm"
                  variant="outline"
                  onPress={() => setEditorInitial({ kind: "account" })}
                />
              </View>
            </View>
            {accounts.length === 0 ? (
              <HudEmpty
                icon="wallet-outline"
                title="No Accounts"
                hint='Tap "+ Account" to add a bank, UPI, cash, credit card, or loan account.'
                action={
                  <Button
                    label="+ Add Account"
                    size="sm"
                    variant="accent"
                    onPress={() => setEditorInitial({ kind: "account" })}
                  />
                }
              />
            ) : accountViewMode === "table" ? (
              <DataTable
                title="Accounts"
                rows={accounts}
                columns={accountColumns}
                rowKey={(a) => a.id}
                density={density}
                onDensityChange={setDensity}
                onRowPress={(acc) => setDetailTarget({ kind: "account", item: acc })}
              />
            ) : (
              <View style={styles.cardList}>
                {accounts.map((acc) => {
                  const isAsset = acc.payload.type === "ASSET";
                  const railColor = isAsset ? financeAccent.fg : palette.warning;
                  return (
                    <HudCard
                      key={acc.id}
                      accent={railColor}
                      onPress={() => setDetailTarget({ kind: "account", item: acc })}
                    >
                      <View style={styles.rowBetween}>
                        <View style={styles.flex}>
                          <RNText style={styles.cardTitle} numberOfLines={1}>
                            {acc.payload.name}
                          </RNText>
                          <RNText style={styles.cardSub} numberOfLines={1}>
                            {acc.payload.type.charAt(0) + acc.payload.type.slice(1).toLowerCase()} ·{" "}
                            {acc.payload.sub_type
                              .replace(/_/g, " ")
                              .toLowerCase()
                              .replace(/\b\w/g, (c) => c.toUpperCase())}
                          </RNText>
                        </View>
                        <RNText style={[styles.cardAmount, { color: railColor }, TABULAR_NUMS]}>
                          {formatPaise(acc.payload.balance_paise)}
                        </RNText>
                      </View>
                    </HudCard>
                  );
                })}
              </View>
            )}

            {cashFlow.length > 0 ? (
              <>
                <SectionLabel label="6-Month Cashflow" />
                <HudCard accent={financeAccent.fg}>
                  <View style={styles.chartRow}>
                    {cashFlow.map((m) => {
                      const incPct = Math.round((m.total_income_paise / maxCashFlowPaise) * 100);
                      const expPct = Math.round((m.total_expense_paise / maxCashFlowPaise) * 100);
                      return (
                        <View key={`${m.year}-${m.month}`} style={styles.chartCol}>
                          <View style={styles.chartBars}>
                            <View
                              style={[
                                styles.chartBarIncome,
                                {
                                  height: `${Math.max(4, incPct)}%`,
                                  backgroundColor: financeAccent.fg,
                                },
                              ]}
                            />
                            <View
                              style={[
                                styles.chartBarExpense,
                                { height: `${Math.max(4, expPct)}%` },
                              ]}
                            />
                          </View>
                          <RNText style={styles.chartLabel}>
                            {formatMonthLabel(m.year, m.month)}
                          </RNText>
                        </View>
                      );
                    })}
                  </View>
                  {topCategories.length > 0 ? (
                    <>
                      <View style={styles.divider} />
                      {topCategories.map(([cat, vals]) => (
                        <Row key={cat} label={cat} value={formatPaise(vals.expense_paise)} mono />
                      ))}
                    </>
                  ) : null}
                </HudCard>
              </>
            ) : null}

            <View style={styles.itemsHeader}>
              <SectionLabel label="Recent Transactions" />
              {groupedTransactions.length > 0 ? (
                <Button
                  label="View All"
                  size="sm"
                  variant="ghost"
                  onPress={() => setTab("transactions")}
                />
              ) : null}
            </View>
            {groupedTransactions.length === 0 ? (
              <HudEmpty
                icon="receipt-outline"
                title="No Transactions"
                hint="Record an expense, income, or transfer to start tracking your double-entry ledger."
              />
            ) : (
              <DataTable
                title="Latest Entries"
                rows={groupedTransactions.slice(0, 5)}
                columns={txColumns}
                rowKey={(tx) => tx.entryGroupId}
                density="compact"
                onRowPress={(tx) => setDetailTarget({ kind: "transaction", item: tx })}
              />
            )}
          </>
        ) : null}

        {tab === "transactions" ? (
          <>
            <View style={styles.itemsHeader}>
              <Text variant="subtitle">
                {filteredTransactions.length}{" "}
                {filteredTransactions.length === 1 ? "Transaction" : "Transactions"}
              </Text>
              <Button
                label="+ New"
                size="sm"
                variant="accent"
                onPress={() => setEditorInitial({ kind: "transaction", txKind: "EXPENSE" })}
              />
            </View>

            <DataToolbar<TxSortField>
              searchQuery={txSearchQuery}
              onSearchChange={setTxSearchQuery}
              searchPlaceholder="Search merchant, category, account..."
              facets={txFacets}
              onToggleFacet={(groupId, value) => {
                if (groupId === "type") toggleTxTypeFilter(value);
                else if (groupId === "status") toggleTxStatusFilter(value);
              }}
              sortField={txSortBy}
              sortDir={txSortDir}
              sortOptions={[
                { field: "occurred_at_ms", label: "Date" },
                { field: "amount_paise", label: "Amount" },
                { field: "merchant", label: "Merchant" },
              ]}
              onSortChange={setTxSort}
              onResetAll={resetTxFilters}
            />

            {filteredTransactions.length === 0 ? (
              <HudEmpty
                icon="receipt-outline"
                title="No Transactions"
                hint='Tap "+ New" to record an expense, income, or transfer.'
                action={
                  <Button
                    label="+ New Transaction"
                    size="sm"
                    variant="accent"
                    onPress={() => setEditorInitial({ kind: "transaction", txKind: "EXPENSE" })}
                  />
                }
              />
            ) : (
              <DataTable
                title="Ledger"
                rows={filteredTransactions}
                columns={txColumns}
                rowKey={(tx) => tx.entryGroupId}
                density={density}
                onDensityChange={setDensity}
                sort={{ key: txSortBy, dir: txSortDir }}
                onSortChange={(next) => setTxSort(next.key as TxSortField, next.dir)}
                onRowPress={(tx) => setDetailTarget({ kind: "transaction", item: tx })}
              />
            )}
          </>
        ) : null}

        {tab === "budgets" ? (
          <>
            <View style={styles.itemsHeader}>
              <Text variant="subtitle">
                {filteredBudgets.length} {filteredBudgets.length === 1 ? "Budget" : "Budgets"}
              </Text>
              <View style={styles.headerRight}>
                {filteredBudgets.length > 0 ? (
                  <ChipRow<ViewMode>
                    options={VIEW_MODE_OPTIONS}
                    value={budgetViewMode}
                    onChange={setBudgetViewMode}
                    accent={financeAccent.fg}
                  />
                ) : null}
                <Button
                  label="+ New"
                  size="sm"
                  variant="accent"
                  onPress={() => setEditorInitial({ kind: "budget" })}
                />
              </View>
            </View>

            <DataToolbar<BudgetSortField>
              searchQuery={budgetSearchQuery}
              onSearchChange={setBudgetSearchQuery}
              searchPlaceholder="Search category..."
              facets={budgetFacets}
              onToggleFacet={(groupId, value) => {
                if (groupId === "period") toggleBudgetPeriodFilter(value);
              }}
              sortField={budgetSortBy}
              sortDir={budgetSortDir}
              sortOptions={[
                { field: "category", label: "Category" },
                { field: "amount_paise", label: "Limit" },
                { field: "percentage_used", label: "% Used" },
              ]}
              onSortChange={setBudgetSort}
              onResetAll={resetBudgetFilters}
            />

            {filteredBudgets.length === 0 ? (
              <HudEmpty
                icon="pie-chart-outline"
                title="No Budgets"
                hint="Set category budgets to power your Daily Safe-to-Spend tracker."
                action={
                  <Button
                    label="+ New Budget"
                    size="sm"
                    variant="accent"
                    onPress={() => setEditorInitial({ kind: "budget" })}
                  />
                }
              />
            ) : budgetViewMode === "table" ? (
              <DataTable
                title="Budgets"
                rows={filteredBudgets}
                columns={budgetColumns}
                rowKey={(b) => b.id}
                density={density}
                onDensityChange={setDensity}
                sort={{ key: budgetSortBy, dir: budgetSortDir }}
                onSortChange={(next) => setBudgetSort(next.key as BudgetSortField, next.dir)}
                onRowPress={(b) => setDetailTarget({ kind: "budget", item: b })}
              />
            ) : (
              <View style={styles.cardList}>
                {filteredBudgets.map((b) => {
                  const st = budgetStatuses[b.id];
                  const spent = st?.spent_paise ?? 0;
                  const pct = st?.percentage_used ?? 0;
                  const barColor =
                    pct >= 100
                      ? palette.danger
                      : pct >= b.payload.alert_threshold_pct
                        ? palette.warning
                        : financeAccent.fg;
                  return (
                    <HudCard
                      key={b.id}
                      accent={barColor}
                      onPress={() => setDetailTarget({ kind: "budget", item: b })}
                    >
                      <View style={styles.rowBetween}>
                        <View style={styles.flex}>
                          <RNText style={styles.cardTitle}>{b.payload.category}</RNText>
                          <RNText style={styles.cardSub}>{b.payload.period}</RNText>
                        </View>
                        <Badge label={`${pct.toFixed(0)}%`} />
                      </View>
                      <ProgressBar pct={pct} color={barColor} />
                      <View style={styles.statsRow}>
                        <StatTile label="Spent" value={formatPaise(spent)} color={barColor} />
                        <StatTile label="Limit" value={formatPaise(b.payload.amount_paise)} />
                        <StatTile
                          label="Safe / Day"
                          value={formatPaise(st?.safe_to_spend_daily_paise ?? 0)}
                        />
                      </View>
                    </HudCard>
                  );
                })}
              </View>
            )}
          </>
        ) : null}

        {tab === "cards" ? (
          <>
            <View style={styles.itemsHeader}>
              <Text variant="subtitle">
                {creditCards.length} {creditCards.length === 1 ? "Card" : "Cards"}
              </Text>
              <Button
                label="+ New"
                size="sm"
                variant="accent"
                onPress={() => setEditorInitial({ kind: "credit_card" })}
              />
            </View>

            {creditCards.length === 0 ? (
              <HudEmpty
                icon="card-outline"
                title="No Credit Cards"
                hint="Add a credit card to track statement cycles, utilization, and due dates."
                action={
                  <Button
                    label="+ Add Card"
                    size="sm"
                    variant="accent"
                    onPress={() => setEditorInitial({ kind: "credit_card" })}
                  />
                }
              />
            ) : (
              <View style={styles.cardList}>
                {creditCards.map((c) => {
                  const accName =
                    accountMap.get(c.payload.account_id)?.payload.name ?? "Credit Card";
                  const st = cardStatuses[c.id];
                  const utilPct = st?.utilization_pct ?? 0;
                  const barColor =
                    utilPct >= 75
                      ? palette.danger
                      : utilPct >= 30
                        ? palette.warning
                        : financeAccent.fg;
                  return (
                    <HudCard
                      key={c.id}
                      accent={barColor}
                      onPress={() => setDetailTarget({ kind: "credit_card", item: c })}
                    >
                      <View style={styles.rowBetween}>
                        <View style={styles.flex}>
                          <RNText style={styles.cardTitle}>{accName}</RNText>
                          <RNText style={styles.cardSub}>
                            Stmt day {c.payload.statement_day} · Due day {c.payload.payment_due_day}
                          </RNText>
                        </View>
                        <Badge label={`${utilPct.toFixed(0)}% used`} />
                      </View>
                      <ProgressBar pct={utilPct} color={barColor} />
                      <View style={styles.statsRow}>
                        <StatTile
                          label="Billed"
                          value={formatPaise(c.payload.current_billed_paise)}
                        />
                        <StatTile
                          label="Unbilled"
                          value={formatPaise(c.payload.current_unbilled_paise)}
                        />
                        {st ? (
                          <StatTile
                            label="Due In"
                            value={`${st.days_until_due}d`}
                            color={barColor}
                          />
                        ) : null}
                      </View>
                    </HudCard>
                  );
                })}
              </View>
            )}
          </>
        ) : null}

        {tab === "loans" ? (
          <>
            <View style={styles.itemsHeader}>
              <Text variant="subtitle">
                {loans.length} {loans.length === 1 ? "Loan" : "Loans"}
              </Text>
              <Button
                label="+ New"
                size="sm"
                variant="accent"
                onPress={() => setEditorInitial({ kind: "loan" })}
              />
            </View>

            {loans.length === 0 ? (
              <HudEmpty
                icon="cash-outline"
                title="No Loans or EMIs"
                hint="Track principal balance, interest rate, and monthly EMI schedules."
                action={
                  <Button
                    label="+ Add Loan"
                    size="sm"
                    variant="accent"
                    onPress={() => setEditorInitial({ kind: "loan" })}
                  />
                }
              />
            ) : (
              <View style={styles.cardList}>
                {loans.map((l) => {
                  const accName = accountMap.get(l.payload.account_id)?.payload.name ?? "Loan";
                  const st = loanStatuses[l.id];
                  const pct = st?.progress_pct ?? 0;
                  return (
                    <HudCard
                      key={l.id}
                      accent={financeAccent.fg}
                      onPress={() => setDetailTarget({ kind: "loan", item: l })}
                    >
                      <View style={styles.rowBetween}>
                        <View style={styles.flex}>
                          <RNText style={styles.cardTitle}>{accName}</RNText>
                          <RNText style={styles.cardSub}>
                            Next EMI {formatShortDate(l.payload.next_due_at_ms)}
                          </RNText>
                        </View>
                        <Badge label={`${pct.toFixed(0)}% paid`} />
                      </View>
                      <ProgressBar pct={pct} color={financeAccent.fg} />
                      <View style={styles.statsRow}>
                        <StatTile
                          label="Remaining"
                          value={formatPaise(l.payload.remaining_principal_paise)}
                        />
                        <StatTile
                          label="EMI"
                          value={formatPaise(l.payload.emi_amount_paise)}
                          color={financeAccent.fg}
                        />
                        <StatTile label="Tenure" value={`${l.payload.remaining_tenure_months}m`} />
                      </View>
                    </HudCard>
                  );
                })}
              </View>
            )}
          </>
        ) : null}

        {tab === "subscriptions" ? (
          <>
            <View style={styles.itemsHeader}>
              <Text variant="subtitle">
                {subscriptions.length}{" "}
                {subscriptions.length === 1 ? "Subscription" : "Subscriptions"}
              </Text>
              <Button
                label="+ New"
                size="sm"
                variant="accent"
                onPress={() => setEditorInitial({ kind: "subscription" })}
              />
            </View>

            {subscriptions.length === 0 ? (
              <HudEmpty
                icon="repeat-outline"
                title="No Subscriptions"
                hint="Track recurring bills and upcoming renewal dates locally."
                action={
                  <Button
                    label="+ Add Subscription"
                    size="sm"
                    variant="accent"
                    onPress={() => setEditorInitial({ kind: "subscription" })}
                  />
                }
              />
            ) : (
              <View style={styles.cardList}>
                {subscriptions.map((s) => {
                  const st = subscriptionStatuses[s.id];
                  const nextLabel = st
                    ? formatShortDate(st.next_billing_ms)
                    : `Day ${s.payload.billing_day}`;
                  const railColor = s.payload.is_paused ? palette.borderStrong : financeAccent.fg;
                  return (
                    <HudCard
                      key={s.id}
                      accent={railColor}
                      onPress={() => setDetailTarget({ kind: "subscription", item: s })}
                    >
                      <View style={styles.rowBetween}>
                        <View style={styles.flex}>
                          <RNText style={styles.cardTitle}>{s.payload.name}</RNText>
                          <RNText style={styles.cardSub}>
                            {s.payload.frequency} ·{" "}
                            {s.payload.is_paused ? "Paused" : `Next: ${nextLabel}`}
                          </RNText>
                        </View>
                        <RNText style={[styles.cardAmount, TABULAR_NUMS]}>
                          {formatPaise(s.payload.amount_paise)}
                        </RNText>
                      </View>
                    </HudCard>
                  );
                })}
              </View>
            )}
          </>
        ) : null}

        {tab === "ious" ? (
          <>
            <HudCard accent={financeAccent.fg}>
              <View style={styles.rowBetween}>
                <Text variant="subtitle">IOUs &amp; Split Expenses</Text>
                <Badge
                  label={`${iouSummary?.open_count ?? 0} Open`}
                  inverted={(iouSummary?.open_count ?? 0) > 0}
                />
              </View>
              <View style={styles.statsRow}>
                <StatTile
                  label="Owed to You"
                  value={formatPaise(iouSummary?.total_lent_outstanding_paise ?? 0)}
                  color={financeAccent.fg}
                />
                <StatTile
                  label="You Owe"
                  value={formatPaise(iouSummary?.total_borrowed_outstanding_paise ?? 0)}
                  color={palette.warning}
                />
                <StatTile
                  label="Net"
                  value={formatPaise(iouSummary?.net_paise ?? 0, { showPlus: true })}
                />
              </View>
            </HudCard>

            <View style={styles.itemsHeader}>
              <Text variant="subtitle">
                {ious.length} {ious.length === 1 ? "Record" : "Records"}
              </Text>
              <View style={styles.headerRight}>
                <Button
                  label="Split Bill"
                  size="sm"
                  variant="outline"
                  onPress={() => setSplitwiseOpen(true)}
                />
                <Button
                  label="+ New IOU"
                  size="sm"
                  variant="accent"
                  onPress={() => setEditorInitial({ kind: "iou" })}
                />
              </View>
            </View>

            {ious.length === 0 ? (
              <HudEmpty
                icon="people-outline"
                title="No IOUs"
                hint="Track money lent to or borrowed from friends with partial settlements."
                action={
                  <Button
                    label="+ New IOU"
                    size="sm"
                    variant="accent"
                    onPress={() => setEditorInitial({ kind: "iou" })}
                  />
                }
              />
            ) : (
              <View style={styles.cardList}>
                {ious.map((iou) => {
                  const total = iou.payload.total_amount_paise;
                  const settled = iou.payload.settled_amount_paise;
                  const remaining = Math.max(0, total - settled);
                  const pct = total > 0 ? Math.round((settled * 100) / total) : 0;
                  const railColor =
                    iou.payload.status === "SETTLED"
                      ? palette.borderStrong
                      : iou.payload.direction === "LENT"
                        ? financeAccent.fg
                        : palette.warning;
                  return (
                    <HudCard
                      key={iou.id}
                      accent={railColor}
                      onPress={() => setDetailTarget({ kind: "iou", item: iou })}
                    >
                      <View style={styles.rowBetween}>
                        <View style={styles.flex}>
                          <RNText style={styles.cardTitle}>{iou.payload.person_name}</RNText>
                          <RNText style={styles.cardSub} numberOfLines={1}>
                            {iou.payload.direction} · {iou.payload.status}
                            {iou.payload.note ? ` · ${iou.payload.note}` : ""}
                          </RNText>
                        </View>
                        <RNText style={[styles.cardAmount, { color: railColor }, TABULAR_NUMS]}>
                          {iou.payload.status === "SETTLED" ? "Settled" : formatPaise(remaining)}
                        </RNText>
                      </View>
                      <ProgressBar pct={pct} color={railColor} height={6} />
                    </HudCard>
                  );
                })}
              </View>
            )}
          </>
        ) : null}

        {tab === "tools" ? (
          <View style={styles.sectionStack}>
            {toolsBanner ? (
              <HudCard accent={financeAccent.fg}>
                <RNText style={styles.infoText}>{toolsBanner}</RNText>
              </HudCard>
            ) : null}

            <View style={styles.itemsHeader}>
              <SectionLabel label="Auto-Categorization Rules" />
              <Button
                label="+ Rule"
                size="sm"
                variant="outline"
                onPress={() => setEditorInitial({ kind: "rule" })}
              />
            </View>
            {rules.length === 0 ? (
              <HudEmpty
                icon="git-branch-outline"
                title="No Categorization Rules"
                hint="Add rules to automatically categorize transactions and imports by merchant or note."
              />
            ) : (
              <View style={styles.cardList}>
                {rules.map((r) => (
                  <HudCard
                    key={r.id}
                    accent={r.payload.is_enabled ? financeAccent.fg : palette.borderStrong}
                    onPress={() => setDetailTarget({ kind: "rule", item: r })}
                  >
                    <View style={styles.rowBetween}>
                      <View style={styles.flex}>
                        <RNText style={styles.cardTitle}>{r.payload.name}</RNText>
                        <RNText style={styles.cardSub} numberOfLines={1}>
                          Match:{" "}
                          {r.payload.match_merchant_contains ??
                            r.payload.match_note_contains ??
                            "Any"}{" "}
                          → {r.payload.set_category ?? "None"}
                        </RNText>
                      </View>
                      <Badge
                        label={r.payload.is_enabled ? "On" : "Off"}
                        inverted={r.payload.is_enabled}
                      />
                    </View>
                  </HudCard>
                ))}
              </View>
            )}

            <SectionLabel label="Gmail Auto-Sync" />
            <HudCard accent={gmailStatus?.connected ? financeAccent.fg : palette.borderStrong}>
              <View style={styles.rowBetween}>
                <View style={styles.flex}>
                  <Text variant="subtitle">
                    {gmailStatus?.connected
                      ? `Connected: ${gmailStatus.email ?? "Gmail"}`
                      : gmailStatus?.configured === false
                        ? "Server Not Configured"
                        : "Gmail Not Connected"}
                  </Text>
                  <Text variant="muted">
                    {gmailStatus?.connected
                      ? gmailStatus.last_synced_at_ms
                        ? `Last synced ${formatShortDate(gmailStatus.last_synced_at_ms)}`
                        : "Background polling active"
                      : gmailStatus?.configured === false
                        ? "Set GMAIL_CLIENT_ID and GMAIL_CLIENT_SECRET on your Spine server."
                        : "Connect Google OAuth to automatically import bank & UPI alert emails."}
                  </Text>
                </View>
                <Badge
                  label={gmailStatus?.connected ? "Active" : "Off"}
                  inverted={Boolean(gmailStatus?.connected)}
                />
              </View>
              {gmailStatus?.connected ? (
                <View style={styles.actionsRow}>
                  <View style={styles.actionItem}>
                    <Button
                      label={gmailBusy ? "Syncing..." : "Sync Gmail Now"}
                      size="sm"
                      loading={gmailBusy}
                      disabled={gmailBusy}
                      onPress={() => {
                        if (!accessToken || !serverUrl) return;
                        setGmailBusy(true);
                        void (async () => {
                          try {
                            const base = serverUrl.replace(/\/+$/, "");
                            const res = await fetch(`${base}/api/v1/finance/gmail/sync`, {
                              method: "POST",
                              headers: { authorization: `Bearer ${accessToken}` },
                            });
                            const data = (await res.json()) as {
                              scanned?: number;
                              imported?: number;
                              error?: string;
                            };
                            if (!res.ok) {
                              setToolsBanner(data.error ?? "Gmail sync failed.");
                            } else {
                              await useSyncStore.getState().syncNow();
                              await loadData();
                              await fetchGmailStatus();
                              setToolsBanner(
                                `Gmail scanned ${data.scanned ?? 0} email(s), imported ${data.imported ?? 0} transaction(s).`,
                              );
                            }
                          } catch {
                            setToolsBanner("Could not reach Spine server for Gmail sync.");
                          } finally {
                            setGmailBusy(false);
                          }
                        })();
                      }}
                    />
                  </View>
                  <View style={styles.actionItem}>
                    <Button
                      label="Disconnect"
                      size="sm"
                      variant="outline"
                      disabled={gmailBusy}
                      onPress={() => {
                        if (!accessToken || !serverUrl) return;
                        setGmailBusy(true);
                        void (async () => {
                          try {
                            const base = serverUrl.replace(/\/+$/, "");
                            await fetch(`${base}/api/v1/finance/gmail`, {
                              method: "DELETE",
                              headers: { authorization: `Bearer ${accessToken}` },
                            });
                            await fetchGmailStatus();
                            setToolsBanner("Gmail disconnected.");
                          } finally {
                            setGmailBusy(false);
                          }
                        })();
                      }}
                    />
                  </View>
                </View>
              ) : (
                <Button
                  label="Connect Gmail"
                  size="sm"
                  disabled={!accessToken || gmailStatus?.configured === false || gmailBusy}
                  onPress={() => {
                    if (!accessToken || !serverUrl) return;
                    void (async () => {
                      try {
                        const base = serverUrl.replace(/\/+$/, "");
                        const res = await fetch(`${base}/api/v1/finance/gmail/connect`, {
                          headers: { authorization: `Bearer ${accessToken}` },
                        });
                        const data = (await res.json()) as { auth_url?: string; error?: string };
                        if (data.auth_url) {
                          await Linking.openURL(data.auth_url);
                        } else {
                          setToolsBanner(data.error ?? "Could not start Gmail OAuth.");
                        }
                      } catch {
                        setToolsBanner("Could not reach Spine server.");
                      }
                    })();
                  }}
                />
              )}
            </HudCard>

            <SectionLabel label="Import &amp; Ingestion" />
            <View style={styles.cardList}>
              <HudCard
                accent={financeAccent.fg}
                onPress={() => {
                  setCsvError(null);
                  setCsvOpen(true);
                }}
              >
                <View style={styles.rowBetween}>
                  <View style={styles.flex}>
                    <RNText style={styles.cardTitle}>Import Bank CSV Statement</RNText>
                    <RNText style={styles.cardSub}>
                      HDFC, Canara, SBI, ICICI, or generic CSV (SHA-256 deduplicated)
                    </RNText>
                  </View>
                  <Ionicons name="chevron-forward" size={16} color={palette.fgSubtle} />
                </View>
              </HudCard>

              <HudCard
                accent={financeAccent.fg}
                onPress={() => {
                  setPdfError(null);
                  setPdfOpen(true);
                }}
              >
                <View style={styles.rowBetween}>
                  <View style={styles.flex}>
                    <RNText style={styles.cardTitle}>Import Bank PDF Statement</RNText>
                    <RNText style={styles.cardSub}>
                      Upload PDF statement to extract &amp; queue transactions as PENDING
                    </RNText>
                  </View>
                  <Ionicons name="chevron-forward" size={16} color={palette.fgSubtle} />
                </View>
              </HudCard>

              <HudCard
                accent={financeAccent.fg}
                onPress={() => {
                  setAlertIngestError(null);
                  setAlertIngestOpen(true);
                }}
              >
                <View style={styles.rowBetween}>
                  <View style={styles.flex}>
                    <RNText style={styles.cardTitle}>Parse Bank SMS / Email Alert</RNText>
                    <RNText style={styles.cardSub}>
                      Paste a debit/credit alert to extract and queue as PENDING
                    </RNText>
                  </View>
                  <Ionicons name="chevron-forward" size={16} color={palette.fgSubtle} />
                </View>
              </HudCard>

              <HudCard
                accent={palette.warning}
                onPress={() => {
                  void runAlertCheck().then((count) => {
                    setToolsBanner(
                      count > 0
                        ? `Created ${count} new blocking alert(s).`
                        : "All due dates and budgets are clear.",
                    );
                  });
                }}
              >
                <View style={styles.rowBetween}>
                  <View style={styles.flex}>
                    <RNText style={styles.cardTitle}>Check Due-Date &amp; Budget Alerts</RNText>
                    <RNText style={styles.cardSub}>
                      Evaluate credit cards, EMIs, subscriptions, budgets, and IOUs
                    </RNText>
                  </View>
                  <Ionicons name="chevron-forward" size={16} color={palette.fgSubtle} />
                </View>
              </HudCard>
            </View>
          </View>
        ) : null}
      </View>

      <FinanceDetailModal
        target={detailTarget}
        onClose={() => setDetailTarget(null)}
        onEdit={(target) => {
          setDetailTarget(null);
          if (target.kind === "account") setEditorInitial({ kind: "account", item: target.item });
          else if (target.kind === "budget")
            setEditorInitial({ kind: "budget", item: target.item });
          else if (target.kind === "credit_card")
            setEditorInitial({ kind: "credit_card", item: target.item });
          else if (target.kind === "loan") setEditorInitial({ kind: "loan", item: target.item });
          else if (target.kind === "subscription")
            setEditorInitial({ kind: "subscription", item: target.item });
          else if (target.kind === "rule") setEditorInitial({ kind: "rule", item: target.item });
          else if (target.kind === "iou") setEditorInitial({ kind: "iou", item: target.item });
        }}
      />

      <FinanceEditorModal
        visible={Boolean(editorInitial)}
        initial={editorInitial}
        onClose={() => setEditorInitial(null)}
      />

      <FinanceSplitwiseModal visible={splitwiseOpen} onClose={() => setSplitwiseOpen(false)} />

      <BottomSheet
        visible={csvOpen}
        title="Import Bank CSV"
        subtitle="SHA-256 deduplicated & queued as PENDING"
        onClose={() => setCsvOpen(false)}
        tall
        footer={
          <Button
            label={saving ? "Importing..." : "Parse & Import"}
            variant="accent"
            loading={saving}
            disabled={!csvForm.formState.isValid || saving}
            onPress={() => void csvForm.handleSubmit(handleRunCsvImport)()}
          />
        }
      >
        <Text variant="muted">
          Import a CSV bank statement. Entries are deduplicated by SHA-256 hash, matched against
          your auto-categorization rules, and queued as PENDING for quick triage.
        </Text>
        {accountOptions.length > 0 ? (
          <Controller
            control={csvForm.control}
            name="csvAccountId"
            render={({ field }) => (
              <Select
                label="Target Account"
                value={field.value}
                options={accountOptions}
                onChange={field.onChange}
                error={csvForm.formState.errors.csvAccountId?.message}
              />
            )}
          />
        ) : (
          <Text variant="muted">Create an account first before importing a CSV.</Text>
        )}
        <Button
          label="Choose CSV File"
          variant="outline"
          onPress={() => void handlePickCsvFile()}
        />
        <Controller
          control={csvForm.control}
          name="csvText"
          render={({ field }) => (
            <Input
              label="Or Paste CSV Content"
              value={field.value}
              onChangeText={field.onChange}
              onBlur={field.onBlur}
              multiline
              mono
              placeholder={"Date,Narration,Debit,Credit\n06/12/2026,UPI-SWIGGY,450.00,"}
              error={csvForm.formState.errors.csvText?.message}
            />
          )}
        />
        <ErrorBanner message={csvError} onDismiss={() => setCsvError(null)} />
      </BottomSheet>

      <BottomSheet
        visible={pdfOpen}
        title="Import Bank PDF"
        subtitle="Parsed locally on your Spine server"
        onClose={() => setPdfOpen(false)}
        tall
        footer={
          <Button
            label={pdfBusy ? "Parsing PDF..." : "Upload & Parse PDF"}
            variant="accent"
            loading={pdfBusy}
            disabled={!pdfBase64 || !pdfForm.formState.isValid || pdfBusy}
            onPress={() => void pdfForm.handleSubmit(handleRunPdfImport)()}
          />
        }
      >
        <Text variant="muted">
          Select a bank statement PDF. Your Spine server extracts transactions locally, deduplicates
          by SHA-256 hash, and queues them as PENDING.
        </Text>
        {accountOptions.length > 0 ? (
          <Controller
            control={pdfForm.control}
            name="pdfAccountId"
            render={({ field }) => (
              <Select
                label="Target Account"
                value={field.value}
                options={accountOptions}
                onChange={field.onChange}
                error={pdfForm.formState.errors.pdfAccountId?.message}
              />
            )}
          />
        ) : (
          <Text variant="muted">Create an account first before importing a PDF.</Text>
        )}
        <Button
          label={pdfFileName ? `Selected: ${pdfFileName}` : "Choose PDF Statement"}
          variant="outline"
          onPress={() => void handlePickPdfFile()}
        />
        <Controller
          control={pdfForm.control}
          name="pdfPassword"
          render={({ field }) => (
            <Input
              label="PDF Password (optional)"
              value={field.value}
              onChangeText={field.onChange}
              onBlur={field.onBlur}
              secureTextEntry
              placeholder="Leave blank if unlocked"
            />
          )}
        />
        <ErrorBanner message={pdfError} onDismiss={() => setPdfError(null)} />
      </BottomSheet>

      <BottomSheet
        visible={alertIngestOpen}
        title="Parse Bank Alert"
        subtitle="Extract amount, merchant & direction locally"
        onClose={() => setAlertIngestOpen(false)}
        tall
        footer={
          <Button
            label={saving ? "Parsing..." : "Parse & Queue"}
            variant="accent"
            loading={saving}
            disabled={!alertForm.formState.isValid || saving}
            onPress={() => void alertForm.handleSubmit(handleRunAlertIngest)()}
          />
        }
      >
        <Text variant="muted">
          Paste an Indian bank or UPI alert (HDFC, Canara, SBI, ICICI, GPay). We extract the amount,
          merchant, and direction locally and queue it as PENDING.
        </Text>
        {accountOptions.length > 0 ? (
          <Controller
            control={alertForm.control}
            name="alertAccountId"
            render={({ field }) => (
              <Select
                label="Target Account"
                value={field.value}
                options={accountOptions}
                onChange={field.onChange}
                error={alertForm.formState.errors.alertAccountId?.message}
              />
            )}
          />
        ) : (
          <Text variant="muted">Create an account first before ingesting alerts.</Text>
        )}
        <Controller
          control={alertForm.control}
          name="alertSource"
          render={({ field }) => (
            <Select
              label="Source"
              value={field.value}
              options={ALERT_SOURCE_OPTIONS}
              onChange={field.onChange}
            />
          )}
        />
        <Controller
          control={alertForm.control}
          name="alertText"
          render={({ field }) => (
            <Input
              label="Alert Text"
              value={field.value}
              onChangeText={field.onChange}
              onBlur={field.onBlur}
              multiline
              placeholder="Rs. 450.00 debited from A/c XX1234 to SWIGGY@okaxis..."
              error={alertForm.formState.errors.alertText?.message}
            />
          )}
        />
        <ErrorBanner message={alertIngestError} onDismiss={() => setAlertIngestError(null)} />
      </BottomSheet>
    </Screen>
  );
}

const createStyles = (palette: ThemePalette) =>
  StyleSheet.create({
    flex: { flex: 1 },
    container: { gap: 14 },
    sectionStack: { gap: 14 },
    cardList: { gap: 10 },
    statsRow: { flexDirection: "row", gap: 8 },
    headerRight: { flexDirection: "row", alignItems: "center", gap: 8 },
    itemsHeader: {
      flexDirection: "row",
      alignItems: "center",
      justifyContent: "space-between",
      gap: 8,
    },
    rowBetween: {
      flexDirection: "row",
      alignItems: "center",
      justifyContent: "space-between",
      gap: 12,
    },
    cardTitle: { fontSize: 15, fontWeight: "700", color: palette.fg },
    cardSub: { fontSize: 12.5, color: palette.fgMuted, marginTop: 2 },
    cardAmount: { fontSize: 15, fontWeight: "800", color: palette.fg },
    actionsRow: {
      flexDirection: "row",
      gap: 8,
    },
    actionItem: {
      flex: 1,
    },
    chartRow: {
      flexDirection: "row",
      alignItems: "flex-end",
      justifyContent: "space-between",
      height: 92,
      gap: 8,
      paddingTop: 8,
    },
    chartCol: {
      flex: 1,
      alignItems: "center",
      gap: 6,
      height: "100%",
    },
    chartBars: {
      flex: 1,
      flexDirection: "row",
      alignItems: "flex-end",
      gap: 3,
      width: "100%",
      justifyContent: "center",
    },
    chartBarIncome: {
      width: 8,
      borderRadius: 3,
      backgroundColor: palette.fg,
    },
    chartBarExpense: {
      width: 8,
      borderRadius: 3,
      backgroundColor: palette.borderStrong,
    },
    chartLabel: {
      fontSize: 10.5,
      color: palette.fgMuted,
      fontWeight: "600",
    },
    divider: {
      height: 1,
      backgroundColor: palette.border,
    },
    infoText: { fontSize: 12.5, color: palette.fg, fontWeight: "500" },
  });
