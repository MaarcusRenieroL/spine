import { Ionicons } from "@expo/vector-icons";
import { useRouter } from "expo-router";
import { useEffect, useState } from "react";
import { Pressable, ScrollView, StyleSheet, View } from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import { ModuleSwitcherModal } from "../../components/module-switcher";
import { ListGroup, ListRow, NavHeader, Screen, SectionLabel } from "../../components/primitives";
import { Badge, Button, Card, Input, Text } from "../../components/ui";
import { useAuthStore } from "../../state/auth-store";
import { useFinanceStore } from "../../state/finance-store";
import { BW } from "../../theme/bw";

type FinanceTab = "accounts" | "transactions" | "budgets" | "cards" | "loans" | "subscriptions";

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

  const [tab, setTab] = useState<FinanceTab>("accounts");
  const [showCreateModal, setShowCreateModal] = useState(false);
  const [createType, setCreateType] = useState<FinanceTab | null>(null);

  useEffect(() => {
    void loadData();
  }, [loadData]);

  const tabs: { id: FinanceTab; label: string; icon: string; count: number }[] = [
    { id: "accounts", label: "Accounts", icon: "cash-outline", count: accounts.length },
    {
      id: "transactions",
      label: "Transactions",
      icon: "swap-horizontal-outline",
      count: transactions.length,
    },
    { id: "budgets", label: "Budgets", icon: "calculator-outline", count: budgets.length },
    { id: "cards", label: "Credit Cards", icon: "card-outline", count: creditCards.length },
    { id: "loans", label: "Loans/EMIs", icon: "cash-outline", count: loans.length },
    {
      id: "subscriptions",
      label: "Subscriptions",
      icon: "calendar-outline",
      count: subscriptions.length,
    },
  ];

  return (
    <Screen
      header={
        <NavHeader
          title="Finance"
          onBack={() => router.back()}
          right={
            <>
              <Pressable
                onPress={() => {
                  setCreateType(tab);
                  setShowCreateModal(true);
                }}
                accessibilityLabel="Create"
                hitSlop={8}
                style={styles.createBtn}
              >
                <Ionicons name="add-outline" size={22} color={BW.fg} />
              </Pressable>
              <Pressable
                onPress={() => setSwitcherOpen(true)}
                accessibilityLabel="Switch module"
                hitSlop={8}
                style={styles.switcherBtn}
              >
                <Ionicons name="grid-outline" size={18} color={BW.fg} />
              </Pressable>
            </>
          }
        />
      }
    >
      <ScrollView contentContainerStyle={styles.scrollContent} showsVerticalScrollIndicator={false}>
        {/* Tab Bar */}
        <View style={styles.tabBar}>
          {tabs.map((t) => (
            <Pressable
              key={t.id}
              onPress={() => setTab(t.id)}
              style={[styles.tab, tab === t.id && styles.tabActive]}
            >
              <Ionicons
                name={t.icon as any}
                size={20}
                color={tab === t.id ? BW.danger : BW.fgMuted}
              />
              <Text variant="caption" style={{ color: tab === t.id ? BW.danger : BW.fgMuted }}>
                {t.label}
              </Text>
              {t.count > 0 && <Badge label={String(t.count)} inverted={tab === t.id} />}
            </Pressable>
          ))}
        </View>

        {/* Tab Content */}
        {tab === "accounts" && <AccountsTab accounts={accounts} loading={loading} />}
        {tab === "transactions" && (
          <TransactionsTab transactions={transactions} loading={loading} />
        )}
        {tab === "budgets" && <BudgetsTab budgets={budgets} loading={loading} />}
        {tab === "cards" && <CreditCardsTab cards={creditCards} loading={loading} />}
        {tab === "loans" && <LoansTab loans={loans} loading={loading} />}
        {tab === "subscriptions" && (
          <SubscriptionsTab subscriptions={subscriptions} loading={loading} />
        )}
      </ScrollView>

      <ModuleSwitcherModal visible={switcherOpen} onClose={() => setSwitcherOpen(false)} />
    </Screen>
  );
}

// ==================== TAB COMPONENTS ====================

function AccountsTab({ accounts, loading }: { accounts: any[]; loading: boolean }) {
  if (loading)
    return (
      <Text variant="muted" style={styles.loading}>
        Loading accounts…
      </Text>
    );
  if (accounts.length === 0) {
    return (
      <Card style={styles.emptyCard}>
        <Text variant="title" style={styles.emptyTitle}>
          No Accounts Yet
        </Text>
        <Text variant="muted" style={styles.emptyText}>
          Create your first account to start tracking finances.
        </Text>
      </Card>
    );
  }

  return (
    <ListGroup>
      {accounts.map((acc) => (
        <ListRow
          key={acc.id}
          label={acc.payload.name}
          subtitle={`${acc.payload.type} • ${acc.payload.sub_type}`}
          value={formatPaise(Number(acc.payload.balance_paise))}
          mono
        />
      ))}
    </ListGroup>
  );
}

function TransactionsTab({ transactions, loading }: { transactions: any[]; loading: boolean }) {
  if (loading)
    return (
      <Text variant="muted" style={styles.loading}>
        Loading transactions…
      </Text>
    );
  if (transactions.length === 0) {
    return (
      <Card style={styles.emptyCard}>
        <Text variant="title" style={styles.emptyTitle}>
          No Transactions
        </Text>
        <Text variant="muted" style={styles.emptyText}>
          Transactions will appear here.
        </Text>
      </Card>
    );
  }

  return (
    <ListGroup>
      {transactions.slice(0, 50).map((tx) => (
        <ListRow
          key={tx.id}
          label={tx.payload.merchant ?? tx.payload.note ?? "Transaction"}
          subtitle={`${tx.payload.category ?? "Uncategorized"} • ${formatDate(tx.payload.occurred_at_ms)}`}
          value={`${tx.payload.amount_paise >= 0 ? "+" : ""}${formatPaise(tx.payload.amount_paise)}`}
          mono
        />
      ))}
    </ListGroup>
  );
}

function BudgetsTab({ budgets, loading }: { budgets: any[]; loading: boolean }) {
  if (loading)
    return (
      <Text variant="muted" style={styles.loading}>
        Loading budgets…
      </Text>
    );
  if (budgets.length === 0) {
    return (
      <Card style={styles.emptyCard}>
        <Text variant="title" style={styles.emptyTitle}>
          No Budgets
        </Text>
        <Text variant="muted" style={styles.emptyText}>
          Set up monthly budgets to track spending.
        </Text>
      </Card>
    );
  }

  return (
    <ListGroup>
      {budgets.map((b) => (
        <ListRow
          key={b.id}
          label={b.payload.category}
          subtitle={`Period: ${b.payload.period}`}
          value={formatPaise(b.payload.amount_paise)}
          mono
        />
      ))}
    </ListGroup>
  );
}

function CreditCardsTab({ cards, loading }: { cards: any[]; loading: boolean }) {
  if (loading)
    return (
      <Text variant="muted" style={styles.loading}>
        Loading cards…
      </Text>
    );
  if (cards.length === 0) {
    return (
      <Card style={styles.emptyCard}>
        <Text variant="title" style={styles.emptyTitle}>
          No Credit Cards
        </Text>
        <Text variant="muted" style={styles.emptyText}>
          Add a credit card to track statements.
        </Text>
      </Card>
    );
  }

  return (
    <ListGroup>
      {cards.map((c) => (
        <ListRow
          key={c.id}
          label={`Card ending in ${c.payload.account_id.slice(-4)}`}
          subtitle={`Statement day: ${c.payload.statement_day}, Due: ${c.payload.payment_due_day}`}
          value={`Billed: ${formatPaise(c.payload.current_billed_paise)}`}
          mono
        />
      ))}
    </ListGroup>
  );
}

function LoansTab({ loans, loading }: { loans: any[]; loading: boolean }) {
  if (loading)
    return (
      <Text variant="muted" style={styles.loading}>
        Loading loans…
      </Text>
    );
  if (loans.length === 0) {
    return (
      <Card style={styles.emptyCard}>
        <Text variant="title" style={styles.emptyTitle}>
          No Loans/EMIs
        </Text>
        <Text variant="muted" style={styles.emptyText}>
          Track your loan repayments here.
        </Text>
      </Card>
    );
  }

  return (
    <ListGroup>
      {loans.map((l) => (
        <ListRow
          key={l.id}
          label={`Loan ${l.payload.account_id.slice(-4)}`}
          subtitle={`EMI: ${formatPaise(l.payload.emi_amount_paise)} • Remaining: ${l.payload.remaining_tenure_months} months`}
          value={`${formatPaise(l.payload.remaining_principal_paise)} left`}
          mono
        />
      ))}
    </ListGroup>
  );
}

function SubscriptionsTab({ subscriptions, loading }: { subscriptions: any[]; loading: boolean }) {
  if (loading)
    return (
      <Text variant="muted" style={styles.loading}>
        Loading subscriptions…
      </Text>
    );
  if (subscriptions.length === 0) {
    return (
      <Card style={styles.emptyCard}>
        <Text variant="title" style={styles.emptyTitle}>
          No Subscriptions
        </Text>
        <Text variant="muted" style={styles.emptyText}>
          Track recurring payments here.
        </Text>
      </Card>
    );
  }

  return (
    <ListGroup>
      {subscriptions.map((s) => (
        <ListRow
          key={s.id}
          label={s.payload.name}
          subtitle={`${s.payload.merchant ?? "Unknown"} • ${s.payload.frequency}`}
          value={`${formatPaise(s.payload.amount_paise)}/${s.payload.frequency.toLowerCase()}`}
          mono
        />
      ))}
    </ListGroup>
  );
}

// ==================== HELPERS ====================

function formatPaise(paise: number): string {
  const sign = paise < 0 ? "-" : "";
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
  scrollContent: {
    flexGrow: 1,
    paddingBottom: 24,
  },
  tabBar: {
    flexDirection: "row",
    flexWrap: "wrap",
    gap: 8,
    paddingHorizontal: 16,
    paddingVertical: 8,
  },
  tab: {
    flexDirection: "row",
    alignItems: "center",
    gap: 6,
    paddingHorizontal: 12,
    paddingVertical: 8,
    borderRadius: 20,
    borderWidth: 1,
    borderColor: BW.border,
    backgroundColor: BW.surface,
  },
  tabActive: {
    backgroundColor: BW.surfaceAlt,
    borderColor: BW.danger,
  },
  emptyCard: {
    padding: 32,
    alignItems: "center",
  },
  emptyTitle: {
    marginBottom: 8,
  },
  emptyText: {
    textAlign: "center",
  },
  loading: {
    textAlign: "center",
    padding: 32,
  },
  createBtn: {
    width: 36,
    height: 36,
    borderRadius: 10,
    borderWidth: 1,
    borderColor: BW.border,
    backgroundColor: BW.surface,
    alignItems: "center",
    justifyContent: "center",
    marginRight: 8,
  },
  switcherBtn: {
    width: 34,
    height: 34,
    borderRadius: 9,
    borderWidth: 1,
    borderColor: BW.border,
    backgroundColor: BW.surface,
    alignItems: "center",
    justifyContent: "center",
  },
});
