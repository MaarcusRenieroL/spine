import { Ionicons } from "@expo/vector-icons";
import * as DocumentPicker from "expo-document-picker";
import * as FileSystem from "expo-file-system";
import { useRouter } from "expo-router";
import { useCallback, useEffect, useMemo, useState } from "react";
import {
  Linking,
  Modal,
  Pressable,
  Text as RNText,
  ScrollView,
  StyleSheet,
  View,
} from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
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
  formatMonthLabel,
  formatPaise,
  formatShortDate,
  groupTransactions,
} from "../../components/finance/finance-metadata";
import { FinanceSplitwiseModal } from "../../components/finance/finance-splitwise-modal";
import { ModuleSwitcherModal } from "../../components/module-switcher";
import {
  ListGroup,
  ListRow,
  NavHeader,
  Row,
  Screen,
  SectionLabel,
  SegmentedControl,
} from "../../components/primitives";
import { Badge, Button, Card, Input, Select, type SelectOption, Text } from "../../components/ui";
import type { FacetGroup } from "../../lib/table-filter";
import { useAuthStore } from "../../state/auth-store";
import { type BudgetSortField, type TxSortField, useFinanceStore } from "../../state/finance-store";
import { useSyncStore } from "../../state/sync-store";
import { BW } from "../../theme/bw";

type FinanceTab =
  | "overview"
  | "transactions"
  | "budgets"
  | "cards"
  | "loans"
  | "subscriptions"
  | "ious"
  | "tools";

const ALERT_SOURCE_OPTIONS: readonly SelectOption<"SMS" | "EMAIL" | "SHORTCUTS">[] = [
  { value: "SMS", label: "Bank / UPI SMS" },
  { value: "EMAIL", label: "Bank Email Alert" },
  { value: "SHORTCUTS", label: "iOS Shortcuts / Other" },
];

export function FinanceScreen() {
  const router = useRouter();
  const [switcherOpen, setSwitcherOpen] = useState(false);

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
    saving,
    error,
    clearError,
    loadData,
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
  const [detailTarget, setDetailTarget] = useState<FinanceDetailTarget | null>(null);
  const [editorInitial, setEditorInitial] = useState<FinanceEditorInitial | null>(null);

  // CSV Import modal
  const [csvOpen, setCsvOpen] = useState(false);
  const [csvAccountId, setCsvAccountId] = useState("");
  const [csvText, setCsvText] = useState("");
  const [csvError, setCsvError] = useState<string | null>(null);

  // Alert Text Ingestion modal
  const [alertIngestOpen, setAlertIngestOpen] = useState(false);
  const [alertAccountId, setAlertAccountId] = useState("");
  const [alertSource, setAlertSource] = useState<"SMS" | "EMAIL" | "SHORTCUTS">("SMS");
  const [alertText, setAlertText] = useState("");
  const [alertIngestError, setAlertIngestError] = useState<string | null>(null);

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
      if (!csvAccountId) setCsvAccountId(accounts[0]!.id);
      if (!alertAccountId) setAlertAccountId(accounts[0]!.id);
    }
  }, [accounts, csvAccountId, alertAccountId]);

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
      setCsvText(text);
    } catch (err) {
      setCsvError(err instanceof Error ? err.message : "Could not read that file.");
    }
  };

  const handleRunCsvImport = async () => {
    if (!csvAccountId) {
      setCsvError("Select a target account first.");
      return;
    }
    if (!csvText.trim()) return;
    setCsvError(null);
    const res = await importCsvStatement(csvText, csvAccountId);
    setToolsBanner(`Imported ${res.imported} transaction(s) as PENDING, skipped ${res.skipped}.`);
    setCsvText("");
    setCsvOpen(false);
  };

  const handleRunAlertIngest = async () => {
    if (!alertAccountId) {
      setAlertIngestError("Select a target account first.");
      return;
    }
    if (!alertText.trim()) return;
    setAlertIngestError(null);
    const res = await ingestAlertText(alertText, alertAccountId, alertSource);
    if (!res.ok) {
      setAlertIngestError(res.error ?? "Failed to parse alert message.");
      return;
    }
    setToolsBanner(
      `Ingested ${res.parsed?.entry_type ?? "transaction"} (${formatPaise(res.parsed?.amount_paise ?? 0)}) as PENDING.`,
    );
    setAlertText("");
    setAlertIngestOpen(false);
  };

  return (
    <Screen
      header={
        <NavHeader
          title="Finance"
          onBack={() => {
            clearError();
            router.back();
          }}
          right={
            <View style={styles.headerRight}>
              <Pressable
                onPress={() => setSwitcherOpen(true)}
                accessibilityLabel="Switch module"
                hitSlop={8}
                style={styles.iconBtn}
              >
                <Ionicons name="grid-outline" size={18} color={BW.fg} />
              </Pressable>
            </View>
          }
        />
      }
    >
      <View style={styles.container}>
        <SegmentedControl<FinanceTab>
          scrollable
          value={tab}
          onChange={setTab}
          options={[
            { value: "overview", label: "Overview" },
            { value: "transactions", label: "Transactions" },
            { value: "budgets", label: "Budgets" },
            { value: "cards", label: "Cards" },
            { value: "loans", label: "Loans" },
            { value: "subscriptions", label: "Subs" },
            { value: "ious", label: "IOUs" },
            { value: "tools", label: "Tools" },
          ]}
        />

        {error ? (
          <View style={styles.errorBanner}>
            <RNText style={styles.errorText}>{error}</RNText>
          </View>
        ) : null}

        {tab === "overview" ? (
          <>
            <Card style={styles.heroCard}>
              <View style={styles.rowBetween}>
                <RNText style={styles.heroLabel}>Net Worth</RNText>
                <Badge
                  label={
                    monthlySummary
                      ? `${formatPaise(monthlySummary.net_paise, { showPlus: true })} mo`
                      : "INR"
                  }
                />
              </View>
              <RNText style={styles.heroAmount}>{formatPaise(netWorthPaise)}</RNText>
              <View style={styles.heroDivider} />
              <View style={styles.rowBetween}>
                <View>
                  <RNText style={styles.heroSubLabel}>Safe to Spend / Day</RNText>
                  <RNText style={styles.heroSubValue}>
                    {formatPaise(safeToSpend?.daily_safe_to_spend_paise ?? 0)}
                  </RNText>
                </View>
                <View style={styles.heroRightCol}>
                  <RNText style={styles.heroSubLabel}>Budget Remaining</RNText>
                  <RNText style={styles.heroSubValue}>
                    {formatPaise(safeToSpend?.total_remaining_paise ?? 0)}
                  </RNText>
                </View>
              </View>
            </Card>

            {pendingCount > 0 ? (
              <Card>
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
                    onPress={() => {
                      filterPendingTransactions();
                      setTab("transactions");
                    }}
                  />
                </View>
              </Card>
            ) : null}

            <View style={styles.actionsRow}>
              <View style={styles.actionItem}>
                <Button
                  label="+ Expense"
                  variant="default"
                  size="sm"
                  onPress={() => setEditorInitial({ kind: "transaction", txKind: "EXPENSE" })}
                />
              </View>
              <View style={styles.actionItem}>
                <Button
                  label="+ Income"
                  variant="outline"
                  size="sm"
                  onPress={() => setEditorInitial({ kind: "transaction", txKind: "INCOME" })}
                />
              </View>
              <View style={styles.actionItem}>
                <Button
                  label="Transfer"
                  variant="outline"
                  size="sm"
                  onPress={() => setEditorInitial({ kind: "transaction", txKind: "TRANSFER" })}
                />
              </View>
            </View>

            <View style={styles.itemsHeader}>
              <SectionLabel label="Accounts" />
              <Button
                label="+ Account"
                size="sm"
                variant="outline"
                onPress={() => setEditorInitial({ kind: "account" })}
              />
            </View>
            {accounts.length === 0 ? (
              <Card>
                <Text variant="subtitle">No Accounts</Text>
                <Text variant="muted">
                  Tap &ldquo;+ Account&rdquo; to add a bank, UPI, cash, credit card, or loan
                  account.
                </Text>
              </Card>
            ) : (
              <ListGroup>
                {accounts.map((acc, idx) => (
                  <ListRow
                    key={acc.id}
                    label={acc.payload.name}
                    subtitle={`${acc.payload.type} · ${acc.payload.sub_type}`}
                    value={formatPaise(acc.payload.balance_paise)}
                    mono
                    chevron
                    isLast={idx === accounts.length - 1}
                    onPress={() => setDetailTarget({ kind: "account", item: acc })}
                  />
                ))}
              </ListGroup>
            )}

            {cashFlow.length > 0 ? (
              <>
                <SectionLabel label="6-Month Cashflow" />
                <Card>
                  <View style={styles.chartRow}>
                    {cashFlow.map((m) => {
                      const incPct = Math.round((m.total_income_paise / maxCashFlowPaise) * 100);
                      const expPct = Math.round((m.total_expense_paise / maxCashFlowPaise) * 100);
                      return (
                        <View key={`${m.year}-${m.month}`} style={styles.chartCol}>
                          <View style={styles.chartBars}>
                            <View
                              style={[styles.chartBarIncome, { height: `${Math.max(4, incPct)}%` }]}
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
                </Card>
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
              <Card>
                <Text variant="subtitle">No Transactions</Text>
                <Text variant="muted">
                  Record an expense, income, or transfer to start tracking your double-entry ledger.
                </Text>
              </Card>
            ) : (
              <ListGroup>
                {groupedTransactions.slice(0, 5).map((tx, idx) => (
                  <ListRow
                    key={tx.entryGroupId}
                    label={tx.merchantOrNote}
                    subtitle={`${tx.category} · ${tx.accountName} · ${formatShortDate(tx.occurredAtMs)}`}
                    value={
                      tx.status === "VOIDED"
                        ? "VOIDED"
                        : tx.status === "PENDING"
                          ? `PENDING · ${formatPaise(tx.displayAmountPaise, { showPlus: true })}`
                          : formatPaise(tx.displayAmountPaise, { showPlus: true })
                    }
                    mono
                    chevron
                    isLast={idx === Math.min(4, groupedTransactions.length - 1)}
                    onPress={() => setDetailTarget({ kind: "transaction", item: tx })}
                  />
                ))}
              </ListGroup>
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
              <Card>
                <Text variant="subtitle">No Transactions</Text>
                <Text variant="muted">
                  Tap &ldquo;+ New&rdquo; to record an expense, income, or transfer.
                </Text>
              </Card>
            ) : (
              <ListGroup>
                {filteredTransactions.map((tx, idx) => (
                  <ListRow
                    key={tx.entryGroupId}
                    label={tx.merchantOrNote}
                    subtitle={`${tx.category} · ${tx.accountName} · ${formatShortDate(tx.occurredAtMs)}`}
                    value={
                      tx.status === "VOIDED"
                        ? "VOIDED"
                        : tx.status === "PENDING"
                          ? `PENDING · ${formatPaise(tx.displayAmountPaise, { showPlus: true })}`
                          : formatPaise(tx.displayAmountPaise, { showPlus: true })
                    }
                    mono
                    chevron
                    isLast={idx === filteredTransactions.length - 1}
                    onPress={() => setDetailTarget({ kind: "transaction", item: tx })}
                  />
                ))}
              </ListGroup>
            )}
          </>
        ) : null}

        {tab === "budgets" ? (
          <>
            <View style={styles.itemsHeader}>
              <Text variant="subtitle">
                {filteredBudgets.length} {filteredBudgets.length === 1 ? "Budget" : "Budgets"}
              </Text>
              <Button
                label="+ New"
                size="sm"
                onPress={() => setEditorInitial({ kind: "budget" })}
              />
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
              <Card>
                <Text variant="subtitle">No Budgets</Text>
                <Text variant="muted">
                  Set category budgets to power your Daily Safe-to-Spend tracker.
                </Text>
              </Card>
            ) : (
              <ListGroup>
                {filteredBudgets.map((b, idx) => {
                  const st = budgetStatuses[b.id];
                  const spent = st?.spent_paise ?? 0;
                  const pct = st?.percentage_used ?? 0;
                  return (
                    <ListRow
                      key={b.id}
                      label={b.payload.category}
                      subtitle={`${b.payload.period} · ${formatPaise(spent)} spent (${pct.toFixed(0)}%)`}
                      value={formatPaise(b.payload.amount_paise)}
                      mono
                      chevron
                      isLast={idx === filteredBudgets.length - 1}
                      onPress={() => setDetailTarget({ kind: "budget", item: b })}
                    />
                  );
                })}
              </ListGroup>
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
                onPress={() => setEditorInitial({ kind: "credit_card" })}
              />
            </View>

            {creditCards.length === 0 ? (
              <Card>
                <Text variant="subtitle">No Credit Cards</Text>
                <Text variant="muted">
                  Add a credit card to track statement cycles, utilization, and due dates.
                </Text>
              </Card>
            ) : (
              <ListGroup>
                {creditCards.map((c, idx) => {
                  const accName =
                    accountMap.get(c.payload.account_id)?.payload.name ?? "Credit Card";
                  const st = cardStatuses[c.id];
                  const util = st ? `${st.utilization_pct.toFixed(0)}% used` : "";
                  return (
                    <ListRow
                      key={c.id}
                      label={accName}
                      subtitle={`Stmt day ${c.payload.statement_day} · Due day ${c.payload.payment_due_day}${util ? ` · ${util}` : ""}`}
                      value={formatPaise(
                        c.payload.current_billed_paise + c.payload.current_unbilled_paise,
                      )}
                      mono
                      chevron
                      isLast={idx === creditCards.length - 1}
                      onPress={() => setDetailTarget({ kind: "credit_card", item: c })}
                    />
                  );
                })}
              </ListGroup>
            )}
          </>
        ) : null}

        {tab === "loans" ? (
          <>
            <View style={styles.itemsHeader}>
              <Text variant="subtitle">
                {loans.length} {loans.length === 1 ? "Loan" : "Loans"}
              </Text>
              <Button label="+ New" size="sm" onPress={() => setEditorInitial({ kind: "loan" })} />
            </View>

            {loans.length === 0 ? (
              <Card>
                <Text variant="subtitle">No Loans or EMIs</Text>
                <Text variant="muted">
                  Track principal balance, interest rate, and monthly EMI schedules.
                </Text>
              </Card>
            ) : (
              <ListGroup>
                {loans.map((l, idx) => {
                  const accName = accountMap.get(l.payload.account_id)?.payload.name ?? "Loan";
                  const st = loanStatuses[l.id];
                  const pct = st ? `${st.progress_pct.toFixed(0)}% paid` : "";
                  return (
                    <ListRow
                      key={l.id}
                      label={accName}
                      subtitle={`EMI ${formatPaise(l.payload.emi_amount_paise)} · ${l.payload.remaining_tenure_months}m left${pct ? ` · ${pct}` : ""}`}
                      value={formatPaise(l.payload.remaining_principal_paise)}
                      mono
                      chevron
                      isLast={idx === loans.length - 1}
                      onPress={() => setDetailTarget({ kind: "loan", item: l })}
                    />
                  );
                })}
              </ListGroup>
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
                onPress={() => setEditorInitial({ kind: "subscription" })}
              />
            </View>

            {subscriptions.length === 0 ? (
              <Card>
                <Text variant="subtitle">No Subscriptions</Text>
                <Text variant="muted">
                  Track recurring bills and upcoming renewal dates locally.
                </Text>
              </Card>
            ) : (
              <ListGroup>
                {subscriptions.map((s, idx) => {
                  const st = subscriptionStatuses[s.id];
                  const nextLabel = st
                    ? formatShortDate(st.next_billing_ms)
                    : `Day ${s.payload.billing_day}`;
                  return (
                    <ListRow
                      key={s.id}
                      label={s.payload.name}
                      subtitle={`${s.payload.frequency} · ${s.payload.is_paused ? "Paused" : `Next: ${nextLabel}`}`}
                      value={formatPaise(s.payload.amount_paise)}
                      mono
                      chevron
                      isLast={idx === subscriptions.length - 1}
                      onPress={() => setDetailTarget({ kind: "subscription", item: s })}
                    />
                  );
                })}
              </ListGroup>
            )}
          </>
        ) : null}

        {tab === "ious" ? (
          <>
            <Card>
              <View style={styles.rowBetween}>
                <Text variant="subtitle">IOUs &amp; Split Expenses</Text>
                <Badge
                  label={`${iouSummary?.open_count ?? 0} Open`}
                  inverted={(iouSummary?.open_count ?? 0) > 0}
                />
              </View>
              <Row
                label="Owed to You"
                value={formatPaise(iouSummary?.total_lent_outstanding_paise ?? 0)}
                mono
              />
              <Row
                label="You Owe"
                value={formatPaise(iouSummary?.total_borrowed_outstanding_paise ?? 0)}
                mono
              />
              <Row
                label="Net Balance"
                value={formatPaise(iouSummary?.net_paise ?? 0, { showPlus: true })}
                mono
              />
            </Card>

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
                  onPress={() => setEditorInitial({ kind: "iou" })}
                />
              </View>
            </View>

            {ious.length === 0 ? (
              <Card>
                <Text variant="subtitle">No IOUs</Text>
                <Text variant="muted">
                  Track money lent to or borrowed from friends with partial settlements.
                </Text>
              </Card>
            ) : (
              <ListGroup>
                {ious.map((iou, idx) => {
                  const remaining = Math.max(
                    0,
                    iou.payload.total_amount_paise - iou.payload.settled_amount_paise,
                  );
                  return (
                    <ListRow
                      key={iou.id}
                      label={iou.payload.person_name}
                      subtitle={`${iou.payload.direction} · ${iou.payload.status}${iou.payload.note ? ` · ${iou.payload.note}` : ""}`}
                      value={iou.payload.status === "SETTLED" ? "Settled" : formatPaise(remaining)}
                      mono
                      chevron
                      isLast={idx === ious.length - 1}
                      onPress={() => setDetailTarget({ kind: "iou", item: iou })}
                    />
                  );
                })}
              </ListGroup>
            )}
          </>
        ) : null}

        {tab === "tools" ? (
          <View style={styles.sectionStack}>
            {toolsBanner ? (
              <View style={styles.infoBanner}>
                <RNText style={styles.infoText}>{toolsBanner}</RNText>
              </View>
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
              <Card>
                <Text variant="subtitle">No Categorization Rules</Text>
                <Text variant="muted">
                  Add rules to automatically categorize transactions and imports by merchant or
                  note.
                </Text>
              </Card>
            ) : (
              <ListGroup>
                {rules.map((r, idx) => (
                  <ListRow
                    key={r.id}
                    label={r.payload.name}
                    subtitle={`Match: ${r.payload.match_merchant_contains ?? r.payload.match_note_contains ?? "Any"} → ${r.payload.set_category ?? "None"}`}
                    value={r.payload.is_enabled ? "On" : "Off"}
                    chevron
                    isLast={idx === rules.length - 1}
                    onPress={() => setDetailTarget({ kind: "rule", item: r })}
                  />
                ))}
              </ListGroup>
            )}

            <SectionLabel label="Gmail Auto-Sync" />
            <Card>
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
            </Card>

            <SectionLabel label="Import &amp; Ingestion" />
            <ListGroup>
              <ListRow
                label="Import Bank CSV Statement"
                subtitle="HDFC, Canara, SBI, ICICI, or generic CSV (SHA-256 deduplicated)"
                chevron
                onPress={() => {
                  setCsvError(null);
                  setCsvOpen(true);
                }}
              />
              <ListRow
                label="Parse Bank SMS / Email Alert"
                subtitle="Paste a debit/credit alert to extract and queue as PENDING"
                chevron
                onPress={() => {
                  setAlertIngestError(null);
                  setAlertIngestOpen(true);
                }}
              />
              <ListRow
                label="Check Due-Date &amp; Budget Alerts"
                subtitle="Evaluate credit cards, EMIs, subscriptions, budgets, and IOUs"
                chevron
                isLast
                onPress={() => {
                  void runAlertCheck().then((count) => {
                    setToolsBanner(
                      count > 0
                        ? `Created ${count} new blocking alert(s).`
                        : "All due dates and budgets are clear.",
                    );
                  });
                }}
              />
            </ListGroup>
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

      <Modal
        visible={csvOpen}
        animationType="slide"
        presentationStyle="pageSheet"
        onRequestClose={() => setCsvOpen(false)}
      >
        <SafeAreaView style={styles.modalSafe}>
          <NavHeader
            title="Import Bank CSV"
            right={
              <Button label="Cancel" variant="ghost" size="sm" onPress={() => setCsvOpen(false)} />
            }
          />
          <ScrollView contentContainerStyle={styles.modalBody} keyboardShouldPersistTaps="handled">
            <Text variant="muted">
              Import a CSV bank statement. Entries are deduplicated by SHA-256 hash, matched against
              your auto-categorization rules, and queued as PENDING for quick triage.
            </Text>
            {accountOptions.length > 0 ? (
              <Select
                label="Target Account"
                value={csvAccountId}
                options={accountOptions}
                onChange={setCsvAccountId}
              />
            ) : (
              <Text variant="muted">Create an account first before importing a CSV.</Text>
            )}
            <Button
              label="Choose CSV File"
              variant="outline"
              onPress={() => void handlePickCsvFile()}
            />
            <Input
              label="Or Paste CSV Content"
              value={csvText}
              onChangeText={setCsvText}
              multiline
              mono
              placeholder={"Date,Narration,Debit,Credit\n06/12/2026,UPI-SWIGGY,450.00,"}
            />
            {csvError ? (
              <View style={styles.errorBanner}>
                <RNText style={styles.errorText}>{csvError}</RNText>
              </View>
            ) : null}
            <Button
              label={saving ? "Importing..." : "Parse & Import"}
              loading={saving}
              disabled={!csvText.trim() || !csvAccountId || saving}
              onPress={() => void handleRunCsvImport()}
            />
          </ScrollView>
        </SafeAreaView>
      </Modal>

      <Modal
        visible={alertIngestOpen}
        animationType="slide"
        presentationStyle="pageSheet"
        onRequestClose={() => setAlertIngestOpen(false)}
      >
        <SafeAreaView style={styles.modalSafe}>
          <NavHeader
            title="Parse Bank Alert"
            right={
              <Button
                label="Cancel"
                variant="ghost"
                size="sm"
                onPress={() => setAlertIngestOpen(false)}
              />
            }
          />
          <ScrollView contentContainerStyle={styles.modalBody} keyboardShouldPersistTaps="handled">
            <Text variant="muted">
              Paste an Indian bank or UPI alert (HDFC, Canara, SBI, ICICI, GPay). We extract the
              amount, merchant, and direction locally and queue it as PENDING.
            </Text>
            {accountOptions.length > 0 ? (
              <Select
                label="Target Account"
                value={alertAccountId}
                options={accountOptions}
                onChange={setAlertAccountId}
              />
            ) : (
              <Text variant="muted">Create an account first before ingesting alerts.</Text>
            )}
            <Select
              label="Source"
              value={alertSource}
              options={ALERT_SOURCE_OPTIONS}
              onChange={setAlertSource}
            />
            <Input
              label="Alert Text"
              value={alertText}
              onChangeText={setAlertText}
              multiline
              placeholder="Rs. 450.00 debited from A/c XX1234 to SWIGGY@okaxis..."
            />
            {alertIngestError ? (
              <View style={styles.errorBanner}>
                <RNText style={styles.errorText}>{alertIngestError}</RNText>
              </View>
            ) : null}
            <Button
              label={saving ? "Parsing..." : "Parse & Queue"}
              loading={saving}
              disabled={!alertText.trim() || !alertAccountId || saving}
              onPress={() => void handleRunAlertIngest()}
            />
          </ScrollView>
        </SafeAreaView>
      </Modal>

      <ModuleSwitcherModal visible={switcherOpen} onClose={() => setSwitcherOpen(false)} />
    </Screen>
  );
}

const styles = StyleSheet.create({
  flex: { flex: 1 },
  container: { gap: 14 },
  sectionStack: { gap: 14 },
  headerRight: { flexDirection: "row", alignItems: "center", gap: 8 },
  iconBtn: {
    width: 34,
    height: 34,
    borderRadius: 9,
    borderWidth: 1,
    borderColor: BW.border,
    backgroundColor: BW.surface,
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
    gap: 12,
  },
  heroCard: {
    backgroundColor: BW.invertedBg,
    borderColor: BW.invertedBg,
    gap: 12,
  },
  heroLabel: {
    color: "rgba(255,255,255,0.65)",
    fontSize: 11.5,
    fontWeight: "600",
    letterSpacing: 0.6,
    textTransform: "uppercase",
  },
  heroAmount: {
    color: BW.invertedFg,
    fontSize: 28,
    fontWeight: "700",
    letterSpacing: -0.6,
  },
  heroDivider: {
    height: 1,
    backgroundColor: "rgba(255,255,255,0.14)",
  },
  heroSubLabel: {
    color: "rgba(255,255,255,0.6)",
    fontSize: 11.5,
    fontWeight: "500",
  },
  heroSubValue: {
    color: BW.invertedFg,
    fontSize: 15,
    fontWeight: "600",
    marginTop: 2,
  },
  heroRightCol: {
    alignItems: "flex-end",
  },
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
    backgroundColor: BW.fg,
  },
  chartBarExpense: {
    width: 8,
    borderRadius: 3,
    backgroundColor: BW.borderStrong,
  },
  chartLabel: {
    fontSize: 10.5,
    color: BW.fgMuted,
    fontWeight: "600",
  },
  divider: {
    height: 1,
    backgroundColor: BW.border,
  },
  errorBanner: {
    borderWidth: 1,
    borderColor: BW.danger,
    backgroundColor: BW.dangerSurface,
    borderRadius: 10,
    padding: 10,
  },
  errorText: { fontSize: 13, color: BW.danger, fontWeight: "500" },
  infoBanner: {
    borderWidth: 1,
    borderColor: BW.borderStrong,
    backgroundColor: BW.surfaceAlt,
    borderRadius: 10,
    padding: 10,
  },
  infoText: { fontSize: 12.5, color: BW.fg, fontWeight: "500" },
  modalSafe: { flex: 1, backgroundColor: BW.bg },
  modalBody: { padding: 20, gap: 14, paddingBottom: 40 },
});
