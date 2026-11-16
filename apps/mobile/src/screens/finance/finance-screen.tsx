import { Ionicons } from "@expo/vector-icons";
import { useRouter } from "expo-router";
import { useEffect, useState } from "react";
import { Modal, Pressable, Text as RNText, ScrollView, StyleSheet, View } from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import { DataToolbar } from "../../components/data-toolbar";
import { ModuleSwitcherModal } from "../../components/module-switcher";
import {
  ListGroup,
  ListRow,
  NavHeader,
  Screen,
  SectionLabel,
  SegmentedControl,
} from "../../components/primitives";
import { Badge, Button, Card, Input, Text } from "../../components/ui";
import { useAuthStore } from "../../state/auth-store";
import { useFinanceStore } from "../../state/finance-store";
import { BW } from "../../theme/bw";

type FinanceTab = "dashboard" | "transactions" | "budgets" | "cards" | "loans" | "subscriptions";

export function FinanceScreen() {
  const router = useRouter();
  const setReturnRouteAfterModules = useAuthStore((s) => s.setReturnRouteAfterModules);
  const [switcherOpen, setSwitcherOpen] = useState(false);

  const {
    accounts,
    transactions,
    budgets,
    creditCards,
    loans,
    subscriptions,
    loading,
    error,
    loadData,
    createAccount,
    createTransaction,
    createBudget,
    createCreditCard,
    createLoan,
    createSubscription,
  } = useFinanceStore();

  const [tab, setTab] = useState<FinanceTab>("dashboard");
  const [detailItem, setDetailItem] = useState<any>(null);
  const [editorOpen, setEditorOpen] = useState(false);
  const [editingItem, setEditingItem] = useState<any>(null);
  const [importOpen, setImportOpen] = useState(false);
  const [importText, setImportText] = useState("");
  const [importError, setImportError] = useState<string | null>(null);
  const [importSummary, setImportSummary] = useState<string | null>(null);

  useEffect(() => {
    void loadData();
  }, [loadData]);

  const transactionFacets = [
    {
      id: "type",
      label: "Type",
      options: [
        { value: "EXPENSE", label: "Expense" },
        { value: "INCOME", label: "Income" },
        { value: "TRANSFER", label: "Transfer" },
      ],
      selected: [] as string[],
    },
    {
      id: "status",
      label: "Status",
      options: [
        { value: "POSTED", label: "Posted" },
        { value: "PENDING", label: "Pending" },
        { value: "VOIDED", label: "Voided" },
      ],
      selected: [] as string[],
    },
  ];

  const budgetFacets = [
    {
      id: "period",
      label: "Period",
      options: [
        { value: "MONTHLY", label: "Monthly" },
        { value: "QUARTERLY", label: "Quarterly" },
        { value: "YEARLY", label: "Yearly" },
      ],
      selected: [] as string[],
    },
  ];

  const transactionSortOptions = [
    { field: "occurred_at_ms", label: "Date" },
    { field: "amount_paise", label: "Amount" },
    { field: "merchant", label: "Merchant" },
  ] as const;

  const budgetSortOptions = [
    { field: "category", label: "Category" },
    { field: "amount_paise", label: "Amount" },
  ] as const;

  const handleTransactionFacet = (groupId: string, value: string) => {
    // Implementation would filter transactions
  };

  const handleBudgetFacet = (groupId: string, value: string) => {
    // Implementation would filter budgets
  };

  const handleTransactionSort = (field: string, dir: "asc" | "desc") => {
    // Implementation would sort transactions
  };

  const handleBudgetSort = (field: string, dir: "asc" | "desc") => {
    // Implementation would sort budgets
  };

  const resetTransactionFilters = () => {
    // Reset transaction filters
  };

  const resetBudgetFilters = () => {
    // Reset budget filters
  };

  const nowMs = Date.now();

  return (
    <Screen
      header={
        <NavHeader
          title="Finance"
          onBack={() => router.back()}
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
      <SegmentedControl<FinanceTab>
        value={tab}
        onChange={setTab}
        options={[
          { value: "dashboard", label: "Dashboard" },
          { value: "transactions", label: "Transactions" },
          { value: "budgets", label: "Budgets" },
          { value: "cards", label: "Cards" },
          { value: "loans", label: "Loans" },
          { value: "subscriptions", label: "Subs" },
        ]}
      />

      {error ? (
        <View style={styles.errorBanner}>
          <RNText style={styles.errorText}>{error}</RNText>
        </View>
      ) : null}

      {tab === "dashboard" && (
        <View style={styles.container}>
          {/* Net Worth Hero */}
          <Card style={styles.heroCard}>
            <Text variant="muted" style={styles.heroLabel}>
              Net Worth
            </Text>
            <Text variant="title" style={styles.heroAmount}>
              ₹12,45,320
            </Text>
            <Text variant="muted" style={styles.heroDelta}>
              ▲ ₹23,450 this month
            </Text>
            <View style={styles.heroProgressWrap}>
              <Text variant="muted" style={styles.heroProgressLabel}>
                Safe to Spend
              </Text>
              <Text variant="title" style={styles.heroProgressAmount}>
                ₹1,422
              </Text>
              <Text variant="muted" style={styles.heroProgressSub}>
                / day · ₹42,660 left
              </Text>
            </View>
          </Card>

          {/* Quick Actions */}
          <View style={styles.actionsGrid}>
            <Button
              label="+ Income"
              onPress={() => {
                /* create income */
              }}
              variant="secondary"
            />
            <Button
              label="− Expense"
              onPress={() => {
                /* create expense */
              }}
              variant="secondary"
            />
            <Button
              label="↔ Transfer"
              onPress={() => {
                /* create transfer */
              }}
              variant="secondary"
            />
            <Button
              label="💳 Card"
              onPress={() => {
                /* create card payment */
              }}
              variant="secondary"
            />
          </View>

          {/* Accounts */}
          <SectionLabel label="Accounts" />
          <ListGroup>
            {accounts.map((acc, idx) => {
              const isLiability = acc.payload.type === "LIABILITY";
              const balance = Number(acc.payload.balance_paise);
              return (
                <ListRow
                  key={acc.id}
                  label={acc.payload.name}
                  subtitle={`${acc.payload.type} · ${acc.payload.sub_type}`}
                  value={isLiability && balance < 0 ? formatPaise(balance) : formatPaise(balance)}
                  mono
                  chevron
                  isLast={idx === accounts.length - 1}
                  onPress={() => setDetailItem(acc)}
                />
              );
            })}
          </ListGroup>

          {/* Recent Transactions */}
          <SectionLabel label="Recent Transactions" />
          <ListGroup>
            {transactions.slice(0, 5).map((tx, idx) => (
              <ListRow
                key={tx.id}
                label={tx.payload.merchant ?? tx.payload.note ?? "Transaction"}
                subtitle={`${tx.payload.category ?? "Uncategorized"} · ${formatDate(tx.payload.occurred_at_ms)}`}
                value={`${tx.payload.amount_paise >= 0 ? "+" : ""}${formatPaise(tx.payload.amount_paise)}`}
                mono
                chevron
                isLast={idx === Math.min(4, transactions.length - 1)}
                onPress={() => setDetailItem(tx)}
              />
            ))}
          </ListGroup>

          <Button
            label="View All Transactions"
            variant="outline"
            onPress={() => setTab("transactions")}
          />
        </View>
      )}

      {tab === "transactions" && (
        <View style={styles.container}>
          <View style={styles.itemsHeader}>
            <Text variant="subtitle">
              {transactions.length} {transactions.length === 1 ? "Transaction" : "Transactions"}
            </Text>
            <Button
              label="+ New"
              size="sm"
              onPress={() => {
                /* create transaction */
              }}
            />
          </View>

          <DataToolbar
            searchQuery=""
            onSearchChange={() => {}}
            searchPlaceholder="Search merchant, note, category..."
            facets={[
              {
                id: "type",
                label: "Type",
                options: [
                  { value: "EXPENSE", label: "Expense" },
                  { value: "INCOME", label: "Income" },
                  { value: "TRANSFER", label: "Transfer" },
                ],
                selected: [] as string[],
              },
              {
                id: "status",
                label: "Status",
                options: [
                  { value: "POSTED", label: "Posted" },
                  { value: "PENDING", label: "Pending" },
                  { value: "VOIDED", label: "Voided" },
                ],
                selected: [] as string[],
              },
            ]}
            onToggleFacet={() => {}}
            sortField="occurred_at_ms"
            sortDir="desc"
            sortOptions={[
              { field: "occurred_at_ms", label: "Date" },
              { field: "amount_paise", label: "Amount" },
              { field: "merchant", label: "Merchant" },
            ]}
            onSortChange={() => {}}
            onResetAll={() => {}}
          />

          {transactions.length === 0 ? (
            <Card>
              <Text variant="subtitle">No Transactions</Text>
              <Text variant="muted">Transactions will appear here.</Text>
            </Card>
          ) : (
            <ListGroup>
              {transactions.map((tx, idx) => (
                <ListRow
                  key={tx.id}
                  label={tx.payload.merchant ?? tx.payload.note ?? "Transaction"}
                  subtitle={`${tx.payload.category ?? "Uncategorized"} · ${formatDate(tx.payload.occurred_at_ms)}`}
                  value={`${tx.payload.amount_paise >= 0 ? "+" : ""}${formatPaise(tx.payload.amount_paise)}`}
                  mono
                  chevron
                  isLast={idx === transactions.length - 1}
                  onPress={() => setDetailItem(tx)}
                />
              ))}
            </ListGroup>
          )}
        </View>
      )}

      {tab === "budgets" && (
        <View style={styles.container}>
          <View style={styles.itemsHeader}>
            <Text variant="subtitle">
              {budgets.length} {budgets.length === 1 ? "Budget" : "Budgets"}
            </Text>
            <Button
              label="+ New"
              size="sm"
              onPress={() => {
                /* create budget */
              }}
            />
          </View>

          <DataToolbar
            searchQuery=""
            onSearchChange={() => {}}
            searchPlaceholder="Search category..."
            facets={[
              {
                id: "period",
                label: "Period",
                options: [
                  { value: "MONTHLY", label: "Monthly" },
                  { value: "QUARTERLY", label: "Quarterly" },
                  { value: "YEARLY", label: "Yearly" },
                ],
                selected: [] as string[],
              },
            ]}
            onToggleFacet={() => {}}
            sortField="category"
            sortDir="asc"
            sortOptions={[
              { field: "category", label: "Category" },
              { field: "amount_paise", label: "Amount" },
            ]}
            onSortChange={() => {}}
            onResetAll={() => {}}
          />

          {budgets.length === 0 ? (
            <Card>
              <Text variant="subtitle">No Budgets</Text>
              <Text variant="muted">Set up monthly budgets to track spending.</Text>
            </Card>
          ) : (
            <ListGroup>
              {budgets.map((b, idx) => {
                const spent = 0;
                const total = b.payload.amount_paise;
                const pct = total > 0 ? (spent / total) * 100 : 0;
                return (
                  <ListRow
                    key={b.id}
                    label={b.payload.category}
                    subtitle={`${b.payload.period} · ${pct.toFixed(0)}% used`}
                    value={formatPaise(b.payload.amount_paise)}
                    mono
                    chevron
                    isLast={idx === budgets.length - 1}
                    onPress={() => setDetailItem(b)}
                  />
                );
              })}
            </ListGroup>
          )}
        </View>
      )}

      {tab === "cards" && (
        <View style={styles.container}>
          <View style={styles.itemsHeader}>
            <Text variant="subtitle">
              {creditCards.length} {creditCards.length === 1 ? "Card" : "Cards"}
            </Text>
            <Button
              label="+ New"
              size="sm"
              onPress={() => {
                /* create card */
              }}
            />
          </View>

          {creditCards.length === 0 ? (
            <Card style={{ marginTop: 16 }}>
              <Text variant="subtitle">No Credit Cards</Text>
              <Text variant="muted">Add a credit card to track statements.</Text>
            </Card>
          ) : (
            <ListGroup>
              {creditCards.map((c, idx) => (
                <ListRow
                  key={c.id}
                  label={`Card ending in ${c.payload.account_id.slice(-4)}`}
                  subtitle={`Statement day: ${c.payload.statement_day} · Due: ${c.payload.payment_due_day}`}
                  value={`Billed: ${formatPaise(c.payload.current_billed_paise)}`}
                  mono
                  chevron
                  isLast={idx === creditCards.length - 1}
                  onPress={() => setDetailItem(c)}
                />
              ))}
            </ListGroup>
          )}
        </View>
      )}

      {tab === "loans" && (
        <View style={styles.container}>
          <View style={styles.itemsHeader}>
            <Text variant="subtitle">
              {loans.length} {loans.length === 1 ? "Loan" : "Loans"}
            </Text>
            <Button
              label="+ New"
              size="sm"
              onPress={() => {
                /* create loan */
              }}
            />
          </View>

          {loans.length === 0 ? (
            <Card style={{ marginTop: 16 }}>
              <Text variant="subtitle">No Loans/EMIs</Text>
              <Text variant="muted">Track your loan repayments here.</Text>
            </Card>
          ) : (
            <ListGroup>
              {loans.map((l, idx) => (
                <ListRow
                  key={l.id}
                  label={`Loan ${l.payload.account_id.slice(-4)}`}
                  subtitle={`EMI: ${formatPaise(l.payload.emi_amount_paise)} · ${l.payload.remaining_tenure_months} months left`}
                  value={`${formatPaise(l.payload.remaining_principal_paise)} left`}
                  mono
                  chevron
                  isLast={idx === loans.length - 1}
                  onPress={() => setDetailItem(l)}
                />
              ))}
            </ListGroup>
          )}
        </View>
      )}

      {tab === "subscriptions" && (
        <View style={styles.container}>
          <View style={styles.itemsHeader}>
            <Text variant="subtitle">
              {subscriptions.length} {subscriptions.length === 1 ? "Subscription" : "Subscriptions"}
            </Text>
            <Button
              label="+ New"
              size="sm"
              onPress={() => {
                /* create subscription */
              }}
            />
          </View>

          {subscriptions.length === 0 ? (
            <Card style={{ marginTop: 16 }}>
              <Text variant="subtitle">No Subscriptions</Text>
              <Text variant="muted">Track recurring payments here.</Text>
            </Card>
          ) : (
            <ListGroup>
              {subscriptions.map((s, idx) => (
                <ListRow
                  key={s.id}
                  label={s.payload.name}
                  subtitle={`${s.payload.merchant ?? "Unknown"} · ${s.payload.frequency}`}
                  value={`${formatPaise(s.payload.amount_paise)}/${s.payload.frequency.toLowerCase()}`}
                  mono
                  chevron
                  isLast={idx === subscriptions.length - 1}
                  onPress={() => setDetailItem(s)}
                />
              ))}
            </ListGroup>
          )}
        </View>
      )}

      <ModuleSwitcherModal visible={switcherOpen} onClose={() => setSwitcherOpen(false)} />
    </Screen>
  );
}

function formatPaise(paise: number): string {
  const sign = paise < 0 ? "−" : "";
  const abs = Math.abs(paise);
  const rupees = Math.floor(abs / 100);
  const paisa = abs % 100;
  return `${sign}₹${rupees.toLocaleString()}.${paisa.toString().padStart(2, "0")}`;
}

function formatDate(ms: number): string {
  const d = new Date(ms);
  return d.toLocaleDateString(undefined, { month: "short", day: "numeric", year: "numeric" });
}

const styles = StyleSheet.create({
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
  container: { gap: 14, paddingHorizontal: 16 },
  heroCard: {
    backgroundColor: BW.fg,
    borderRadius: 16,
    padding: 20,
    marginBottom: 16,
  },
  heroLabel: {
    color: "rgba(255,255,255,0.6)",
    textTransform: "uppercase",
    letterSpacing: 0.5,
    marginBottom: 8,
  },
  heroAmount: { color: "#FAFAFA", marginBottom: 8 },
  heroDelta: { color: "#34D399", marginBottom: 16 },
  heroProgressWrap: { gap: 4 },
  heroProgressLabel: { color: "rgba(255,255,255,0.6)" },
  heroProgressAmount: { color: "#FAFAFA" },
  heroProgressSub: { color: "rgba(255,255,255,0.6)" },
  actionsGrid: { flexDirection: "row", gap: 8, marginBottom: 16 },
  itemsHeader: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    paddingHorizontal: 16,
    marginBottom: 8,
  },
  errorBanner: {
    borderWidth: 1,
    borderColor: BW.danger,
    backgroundColor: BW.dangerSurface,
    borderRadius: 10,
    padding: 10,
    marginHorizontal: 16,
    marginBottom: 8,
  },
  errorText: { fontSize: 13, color: BW.danger, fontWeight: "500" },
});
