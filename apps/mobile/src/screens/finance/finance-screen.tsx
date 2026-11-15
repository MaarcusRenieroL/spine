import { Ionicons } from "@expo/vector-icons";
import { useRouter } from "expo-router";
import { useEffect, useState } from "react";
import {
  Alert,
  Keyboard,
  Modal,
  Pressable,
  ScrollView,
  StyleSheet,
  TextInput,
  View,
} from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import { ModuleSwitcherModal } from "../../components/module-switcher";
import { ListGroup, ListRow, NavHeader, Screen, SectionLabel } from "../../components/primitives";
import { Badge, Button, Card, Input, Text } from "../../components/ui";
import { useAuthStore } from "../../state/auth-store";
import { useFinanceStore } from "../../state/finance-store";
import { BW } from "../../theme/bw";

type FinanceTab = "accounts" | "transactions" | "budgets" | "cards" | "loans" | "subscriptions";

type CreateFormData = {
  // Account
  name: string;
  type: "ASSET" | "LIABILITY" | "EQUITY" | "INCOME" | "EXPENSE";
  sub_type:
    | "BANK"
    | "UPI"
    | "CASH_IN_HAND"
    | "CREDIT_CARD"
    | "LOAN"
    | "INCOME"
    | "EXPENSE"
    | "EQUITY";
  balance_paise: string;
  institution: string;
  // Transaction
  entry_type: "EXPENSE" | "INCOME" | "TRANSFER";
  account_id: string;
  counterparty_account_id: string;
  amount_paise: string;
  note: string;
  merchant: string;
  category: string;
  // Budget
  period: "MONTHLY" | "QUARTERLY" | "YEARLY";
  period_start_ms: string;
  amount_paise_budget: string;
  // Credit Card
  statement_day: string;
  payment_due_day: string;
  credit_limit_paise: string;
  // Loan
  original_principal_paise: string;
  interest_rate_annual_bps: string;
  tenure_months: string;
  emi_amount_paise: string;
  next_due_at_ms: string;
  // Subscription
  subscription_merchant: string;
  frequency: "DAILY" | "WEEKLY" | "MONTHLY" | "QUARTERLY" | "YEARLY";
  billing_day: string;
  start_at_ms: string;
  amount_paise_sub: string;
};

const TYPE_OPTIONS = [
  { value: "ASSET", label: "Asset" },
  { value: "LIABILITY", label: "Liability" },
  { value: "EQUITY", label: "Equity" },
  { value: "INCOME", label: "Income" },
  { value: "EXPENSE", label: "Expense" },
] as const;

const SUBTYPE_OPTIONS: Record<string, { value: string; label: string }[]> = {
  ASSET: [
    { value: "BANK", label: "Bank" },
    { value: "UPI", label: "UPI" },
    { value: "CASH_IN_HAND", label: "Cash in Hand" },
  ],
  LIABILITY: [
    { value: "CREDIT_CARD", label: "Credit Card" },
    { value: "LOAN", label: "Loan" },
  ],
  EQUITY: [{ value: "EQUITY", label: "Equity" }],
  INCOME: [{ value: "INCOME", label: "Income" }],
  EXPENSE: [{ value: "EXPENSE", label: "Expense" }],
};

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
  const [formData, setFormData] = useState<CreateFormData>({
    name: "",
    type: "ASSET",
    sub_type: "BANK",
    balance_paise: "0",
    institution: "",
    entry_type: "EXPENSE",
    account_id: "",
    counterparty_account_id: "",
    amount_paise: "0",
    note: "",
    merchant: "",
    category: "",
    period: "MONTHLY",
    period_start_ms: "",
    amount_paise_budget: "0",
    statement_day: "1",
    payment_due_day: "1",
    credit_limit_paise: "0",
    original_principal_paise: "0",
    interest_rate_annual_bps: "1000",
    tenure_months: "12",
    emi_amount_paise: "0",
    next_due_at_ms: "",
    subscription_merchant: "",
    frequency: "MONTHLY",
    billing_day: "1",
    start_at_ms: "",
    amount_paise_sub: "0",
  });
  const [formError, setFormError] = useState<string | null>(null);

  useEffect(() => {
    void loadData();
  }, [loadData]);

  useEffect(() => {
    if (showCreateModal) {
      setFormData({
        name: "",
        type: "ASSET",
        sub_type: "BANK",
        balance_paise: "0",
        institution: "",
        entry_type: "EXPENSE",
        account_id: "",
        counterparty_account_id: "",
        amount_paise: "0",
        note: "",
        merchant: "",
        category: "",
        period: "MONTHLY",
        period_start_ms: new Date(new Date().setDate(1)).getTime().toString(),
        amount_paise_budget: "0",
        statement_day: "1",
        payment_due_day: "1",
        credit_limit_paise: "0",
        original_principal_paise: "0",
        interest_rate_annual_bps: "1000",
        tenure_months: "12",
        emi_amount_paise: "0",
        next_due_at_ms: new Date(Date.now() + 30 * 24 * 60 * 60 * 1000).getTime().toString(),
        subscription_merchant: "",
        frequency: "MONTHLY",
        billing_day: "1",
        start_at_ms: new Date().getTime().toString(),
        amount_paise_sub: "0",
      });
      setFormError(null);
    }
  }, [showCreateModal]);

  const handleCreate = async () => {
    setFormError(null);
    try {
      let result: any = null;
      switch (createType) {
        case "accounts":
          result = await createAccount({
            name: formData.name,
            type: formData.type as any,
            sub_type: formData.sub_type as any,
            balance_paise: Number.parseInt(formData.balance_paise) || 0,
            institution: formData.institution || null,
          });
          break;
        case "transactions":
          result = await createTransaction({
            entry_type: formData.entry_type as any,
            legs: [
              {
                account_id: formData.account_id,
                amount_paise: Number.parseInt(formData.amount_paise) || 0,
                counterparty_account_id: formData.counterparty_account_id || null,
              },
              {
                account_id: formData.counterparty_account_id,
                amount_paise: -(Number.parseInt(formData.amount_paise) || 0),
                counterparty_account_id: formData.account_id,
              },
            ],
            note: formData.note || null,
            merchant: formData.merchant || null,
            category: formData.category || null,
            occurred_at_ms: Date.now(),
          });
          break;
        case "budgets":
          result = await createBudget({
            category: formData.category,
            period: formData.period as any,
            period_start_ms: Number.parseInt(formData.period_start_ms) || Date.now(),
            amount_paise: Number.parseInt(formData.amount_paise_budget) || 0,
          });
          break;
        case "cards": {
          const ccAccount = await createAccount({
            name: formData.name,
            type: "LIABILITY",
            sub_type: "CREDIT_CARD",
            balance_paise: 0,
            credit_limit_paise: Number.parseInt(formData.credit_limit_paise) || null,
            institution: formData.institution || null,
          });
          if (ccAccount) {
            result = await createCreditCard({
              account_id: ccAccount.id,
              statement_day: Number.parseInt(formData.statement_day) || 1,
              payment_due_day: Number.parseInt(formData.payment_due_day) || 1,
            });
          }
          break;
        }
        case "loans": {
          const loanAccount = await createAccount({
            name: formData.name,
            type: "LIABILITY",
            sub_type: "LOAN",
            balance_paise: -(Number.parseInt(formData.original_principal_paise) || 0),
            principal_paise: Number.parseInt(formData.original_principal_paise) || null,
            emi_amount_paise: Number.parseInt(formData.emi_amount_paise) || null,
            remaining_tenure_months: Number.parseInt(formData.tenure_months) || null,
            institution: formData.institution || null,
          });
          if (loanAccount) {
            result = await createLoan({
              account_id: loanAccount.id,
              original_principal_paise: Number.parseInt(formData.original_principal_paise) || 0,
              interest_rate_annual_bps: Number.parseInt(formData.interest_rate_annual_bps) || 1000,
              tenure_months: Number.parseInt(formData.tenure_months) || 12,
              emi_amount_paise: Number.parseInt(formData.emi_amount_paise) || 0,
              next_due_at_ms:
                Number.parseInt(formData.next_due_at_ms) || Date.now() + 30 * 24 * 60 * 60 * 1000,
            });
          }
          break;
        }
        case "subscriptions":
          result = await createSubscription({
            name: formData.name,
            merchant: formData.subscription_merchant || null,
            amount_paise: Number.parseInt(formData.amount_paise_sub) || 0,
            frequency: formData.frequency as any,
            billing_day: Number.parseInt(formData.billing_day) || 1,
            start_at_ms: Number.parseInt(formData.start_at_ms) || Date.now(),
            category: formData.category || null,
          });
          break;
      }
      if (result) {
        setShowCreateModal(false);
        setCreateType(null);
      } else if (!result && createType !== "cards" && createType !== "loans") {
        setFormError("Failed to create. Please try again.");
      }
    } catch (e) {
      setFormError(e instanceof Error ? e.message : "Failed to create");
    }
  };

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

  const renderModalContent = () => {
    if (!createType) return null;

    switch (createType) {
      case "accounts":
        return (
          <View style={styles.modalSection}>
            <Text variant="subtitle" style={styles.modalLabel}>
              Account Name
            </Text>
            <Input
              value={formData.name}
              onChangeText={(v) => setFormData({ ...formData, name: v })}
              placeholder="e.g., HDFC Savings"
              autoCapitalize="words"
            />
            <Text variant="subtitle" style={styles.modalLabel}>
              Type
            </Text>
            <View style={styles.selectRow}>
              {TYPE_OPTIONS.map((opt) => (
                <Pressable
                  key={opt.value}
                  onPress={() =>
                    setFormData({
                      ...formData,
                      type: opt.value as any,
                      sub_type: SUBTYPE_OPTIONS[opt.value]?.[0]?.value as any,
                    })
                  }
                  style={[styles.typeChip, formData.type === opt.value && styles.typeChipActive]}
                >
                  <Text
                    variant="caption"
                    style={{ color: formData.type === opt.value ? BW.invertedFg : BW.fg }}
                  >
                    {opt.label}
                  </Text>
                </Pressable>
              ))}
            </View>
            <Text variant="subtitle" style={styles.modalLabel}>
              Sub-type
            </Text>
            <View style={styles.selectRow}>
              {SUBTYPE_OPTIONS[formData.type]?.map((opt) => (
                <Pressable
                  key={opt.value}
                  onPress={() => setFormData({ ...formData, sub_type: opt.value as any })}
                  style={[
                    styles.typeChip,
                    formData.sub_type === opt.value && styles.typeChipActive,
                  ]}
                >
                  <Text
                    variant="caption"
                    style={{ color: formData.sub_type === opt.value ? BW.invertedFg : BW.fg }}
                  >
                    {opt.label}
                  </Text>
                </Pressable>
              ))}
            </View>
            <Text variant="subtitle" style={styles.modalLabel}>
              Opening Balance (₹)
            </Text>
            <Input
              value={formData.balance_paise}
              onChangeText={(v) => setFormData({ ...formData, balance_paise: v })}
              placeholder="0"
              keyboardType="numeric"
            />
            <Text variant="subtitle" style={styles.modalLabel}>
              Institution (optional)
            </Text>
            <Input
              value={formData.institution}
              onChangeText={(v) => setFormData({ ...formData, institution: v })}
              placeholder="e.g., HDFC Bank"
              autoCapitalize="words"
            />
          </View>
        );
      case "transactions":
        return (
          <View style={styles.modalSection}>
            <Text variant="subtitle" style={styles.modalLabel}>
              Transaction Type
            </Text>
            <View style={styles.selectRow}>
              {["EXPENSE", "INCOME", "TRANSFER"].map((t) => (
                <Pressable
                  key={t}
                  onPress={() => setFormData({ ...formData, entry_type: t as any })}
                  style={[styles.typeChip, formData.entry_type === t && styles.typeChipActive]}
                >
                  <Text
                    variant="caption"
                    style={{ color: formData.entry_type === t ? BW.invertedFg : BW.fg }}
                  >
                    {t}
                  </Text>
                </Pressable>
              ))}
            </View>
            <Text variant="subtitle" style={styles.modalLabel}>
              From Account
            </Text>
            <View style={styles.selectRow}>
              {accounts.map((acc) => (
                <Pressable
                  key={acc.id}
                  onPress={() => setFormData({ ...formData, account_id: acc.id })}
                  style={[styles.typeChip, formData.account_id === acc.id && styles.typeChipActive]}
                >
                  <Text
                    variant="caption"
                    style={{ color: formData.account_id === acc.id ? BW.invertedFg : BW.fg }}
                  >
                    {acc.payload.name}
                  </Text>
                </Pressable>
              ))}
            </View>
            <Text variant="subtitle" style={styles.modalLabel}>
              To Account
            </Text>
            <View style={styles.selectRow}>
              {accounts
                .filter((a) => a.id !== formData.account_id)
                .map((acc) => (
                  <Pressable
                    key={acc.id}
                    onPress={() => setFormData({ ...formData, counterparty_account_id: acc.id })}
                    style={[
                      styles.typeChip,
                      formData.counterparty_account_id === acc.id && styles.typeChipActive,
                    ]}
                  >
                    <Text
                      variant="caption"
                      style={{
                        color: formData.counterparty_account_id === acc.id ? BW.invertedFg : BW.fg,
                      }}
                    >
                      {acc.payload.name}
                    </Text>
                  </Pressable>
                ))}
            </View>
            <Text variant="subtitle" style={styles.modalLabel}>
              Amount (₹)
            </Text>
            <Input
              value={formData.amount_paise}
              onChangeText={(v) => setFormData({ ...formData, amount_paise: v })}
              placeholder="0"
              keyboardType="numeric"
            />
            <Text variant="subtitle" style={styles.modalLabel}>
              Note (optional)
            </Text>
            <Input
              value={formData.note}
              onChangeText={(v) => setFormData({ ...formData, note: v })}
              placeholder="e.g., Grocery shopping"
              autoCapitalize="sentences"
            />
            <Text variant="subtitle" style={styles.modalLabel}>
              Merchant (optional)
            </Text>
            <Input
              value={formData.merchant}
              onChangeText={(v) => setFormData({ ...formData, merchant: v })}
              placeholder="e.g., Big Bazaar"
              autoCapitalize="words"
            />
            <Text variant="subtitle" style={styles.modalLabel}>
              Category (optional)
            </Text>
            <Input
              value={formData.category}
              onChangeText={(v) => setFormData({ ...formData, category: v })}
              placeholder="e.g., Food, Transport"
              autoCapitalize="words"
            />
          </View>
        );
      case "budgets":
        return (
          <View style={styles.modalSection}>
            <Text variant="subtitle" style={styles.modalLabel}>
              Category
            </Text>
            <Input
              value={formData.category}
              onChangeText={(v) => setFormData({ ...formData, category: v })}
              placeholder="e.g., Food, Transport, Shopping"
              autoCapitalize="words"
            />
            <Text variant="subtitle" style={styles.modalLabel}>
              Period
            </Text>
            <View style={styles.selectRow}>
              {["MONTHLY", "QUARTERLY", "YEARLY"].map((p) => (
                <Pressable
                  key={p}
                  onPress={() => setFormData({ ...formData, period: p as any })}
                  style={[styles.typeChip, formData.period === p && styles.typeChipActive]}
                >
                  <Text
                    variant="caption"
                    style={{ color: formData.period === p ? BW.invertedFg : BW.fg }}
                  >
                    {p}
                  </Text>
                </Pressable>
              ))}
            </View>
            <Text variant="subtitle" style={styles.modalLabel}>
              Period Start
            </Text>
            <Input
              value={formData.period_start_ms}
              onChangeText={(v) => setFormData({ ...formData, period_start_ms: v })}
              placeholder={new Date(new Date().setDate(1)).getTime().toString()}
              keyboardType="numeric"
            />
            <Text variant="subtitle" style={styles.modalLabel}>
              Budget Amount (₹)
            </Text>
            <Input
              value={formData.amount_paise_budget}
              onChangeText={(v) => setFormData({ ...formData, amount_paise_budget: v })}
              placeholder="0"
              keyboardType="numeric"
            />
          </View>
        );
      case "cards":
        return (
          <View style={styles.modalSection}>
            <Text variant="subtitle" style={styles.modalLabel}>
              Card Name
            </Text>
            <Input
              value={formData.name}
              onChangeText={(v) => setFormData({ ...formData, name: v })}
              placeholder="e.g., HDFC Regalia"
              autoCapitalize="words"
            />
            <Text variant="subtitle" style={styles.modalLabel}>
              Credit Limit (₹)
            </Text>
            <Input
              value={formData.credit_limit_paise}
              onChangeText={(v) => setFormData({ ...formData, credit_limit_paise: v })}
              placeholder="0"
              keyboardType="numeric"
            />
            <Text variant="subtitle" style={styles.modalLabel}>
              Statement Day (1-28)
            </Text>
            <Input
              value={formData.statement_day}
              onChangeText={(v) => setFormData({ ...formData, statement_day: v })}
              placeholder="1"
              keyboardType="numeric"
            />
            <Text variant="subtitle" style={styles.modalLabel}>
              Payment Due Day (1-28)
            </Text>
            <Input
              value={formData.payment_due_day}
              onChangeText={(v) => setFormData({ ...formData, payment_due_day: v })}
              placeholder="1"
              keyboardType="numeric"
            />
            <Text variant="subtitle" style={styles.modalLabel}>
              Institution (optional)
            </Text>
            <Input
              value={formData.institution}
              onChangeText={(v) => setFormData({ ...formData, institution: v })}
              placeholder="e.g., HDFC Bank"
              autoCapitalize="words"
            />
          </View>
        );
      case "loans":
        return (
          <View style={styles.modalSection}>
            <Text variant="subtitle" style={styles.modalLabel}>
              Loan Name
            </Text>
            <Input
              value={formData.name}
              onChangeText={(v) => setFormData({ ...formData, name: v })}
              placeholder="e.g., Home Loan"
              autoCapitalize="words"
            />
            <Text variant="subtitle" style={styles.modalLabel}>
              Principal Amount (₹)
            </Text>
            <Input
              value={formData.original_principal_paise}
              onChangeText={(v) => setFormData({ ...formData, original_principal_paise: v })}
              placeholder="0"
              keyboardType="numeric"
            />
            <Text variant="subtitle" style={styles.modalLabel}>
              Interest Rate (% per year)
            </Text>
            <Input
              value={formData.interest_rate_annual_bps}
              onChangeText={(v) => setFormData({ ...formData, interest_rate_annual_bps: v })}
              placeholder="10.00"
              keyboardType="numeric"
            />
            <Text variant="subtitle" style={styles.modalLabel}>
              Tenure (months)
            </Text>
            <Input
              value={formData.tenure_months}
              onChangeText={(v) => setFormData({ ...formData, tenure_months: v })}
              placeholder="12"
              keyboardType="numeric"
            />
            <Text variant="subtitle" style={styles.modalLabel}>
              EMI Amount (₹)
            </Text>
            <Input
              value={formData.emi_amount_paise}
              onChangeText={(v) => setFormData({ ...formData, emi_amount_paise: v })}
              placeholder="0"
              keyboardType="numeric"
            />
            <Text variant="subtitle" style={styles.modalLabel}>
              First Due Date (timestamp)
            </Text>
            <Input
              value={formData.next_due_at_ms}
              onChangeText={(v) => setFormData({ ...formData, next_due_at_ms: v })}
              placeholder={new Date(Date.now() + 30 * 24 * 60 * 60 * 1000).getTime().toString()}
              keyboardType="numeric"
            />
            <Text variant="subtitle" style={styles.modalLabel}>
              Institution (optional)
            </Text>
            <Input
              value={formData.institution}
              onChangeText={(v) => setFormData({ ...formData, institution: v })}
              placeholder="e.g., SBI"
              autoCapitalize="words"
            />
          </View>
        );
      case "subscriptions":
        return (
          <View style={styles.modalSection}>
            <Text variant="subtitle" style={styles.modalLabel}>
              Name
            </Text>
            <Input
              value={formData.name}
              onChangeText={(v) => setFormData({ ...formData, name: v })}
              placeholder="e.g., Netflix"
              autoCapitalize="words"
            />
            <Text variant="subtitle" style={styles.modalLabel}>
              Merchant (optional)
            </Text>
            <Input
              value={formData.subscription_merchant}
              onChangeText={(v) => setFormData({ ...formData, subscription_merchant: v })}
              placeholder="e.g., Netflix Inc."
              autoCapitalize="words"
            />
            <Text variant="subtitle" style={styles.modalLabel}>
              Amount (₹)
            </Text>
            <Input
              value={formData.amount_paise_sub}
              onChangeText={(v) => setFormData({ ...formData, amount_paise_sub: v })}
              placeholder="0"
              keyboardType="numeric"
            />
            <Text variant="subtitle" style={styles.modalLabel}>
              Frequency
            </Text>
            <View style={styles.selectRow}>
              {["DAILY", "WEEKLY", "MONTHLY", "QUARTERLY", "YEARLY"].map((f) => (
                <Pressable
                  key={f}
                  onPress={() => setFormData({ ...formData, frequency: f as any })}
                  style={[styles.typeChip, formData.frequency === f && styles.typeChipActive]}
                >
                  <Text
                    variant="caption"
                    style={{ color: formData.frequency === f ? BW.invertedFg : BW.fg }}
                  >
                    {f}
                  </Text>
                </Pressable>
              ))}
            </View>
            <Text variant="subtitle" style={styles.modalLabel}>
              Billing Day (1-28)
            </Text>
            <Input
              value={formData.billing_day}
              onChangeText={(v) => setFormData({ ...formData, billing_day: v })}
              placeholder="1"
              keyboardType="numeric"
            />
            <Text variant="subtitle" style={styles.modalLabel}>
              Start Date (timestamp)
            </Text>
            <Input
              value={formData.start_at_ms}
              onChangeText={(v) => setFormData({ ...formData, start_at_ms: v })}
              placeholder={new Date().getTime().toString()}
              keyboardType="numeric"
            />
            <Text variant="subtitle" style={styles.modalLabel}>
              Category (optional)
            </Text>
            <Input
              value={formData.category}
              onChangeText={(v) => setFormData({ ...formData, category: v })}
              placeholder="e.g., Entertainment, Utilities"
              autoCapitalize="words"
            />
          </View>
        );
      default:
        return null;
    }
  };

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

      {/* Create Modal */}
      <Modal
        visible={showCreateModal}
        animationType="slide"
        transparent={true}
        onRequestClose={() => {
          setShowCreateModal(false);
          setCreateType(null);
        }}
      >
        <Pressable
          style={styles.modalOverlay}
          onPress={() => {
            setShowCreateModal(false);
            setCreateType(null);
          }}
        >
          <View style={styles.modalContainer}>
            <View style={styles.modalHeader}>
              <Text variant="title">
                Create{" "}
                {createType
                  ? createType.charAt(0).toUpperCase() + createType.slice(1).replace("s", "")
                  : ""}
              </Text>
              <Pressable
                onPress={() => {
                  setShowCreateModal(false);
                  setCreateType(null);
                }}
              >
                <Ionicons name="close-outline" size={24} color={BW.fg} />
              </Pressable>
            </View>
            {formError && (
              <View style={styles.errorBanner}>
                <Text variant="caption" style={{ color: BW.danger }}>
                  {formError}
                </Text>
              </View>
            )}
            <ScrollView
              style={styles.modalScroll}
              contentContainerStyle={styles.modalScrollContent}
            >
              {renderModalContent()}
            </ScrollView>
            <View style={styles.modalActions}>
              <Button
                label="Cancel"
                variant="outline"
                onPress={() => {
                  setShowCreateModal(false);
                  setCreateType(null);
                }}
              />
              <Button label="Create" onPress={handleCreate} loading={loading} />
            </View>
          </View>
        </Pressable>
      </Modal>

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
  // Modal styles
  modalOverlay: {
    flex: 1,
    backgroundColor: "rgba(0,0,0,0.5)",
    justifyContent: "flex-end",
  },
  modalContainer: {
    backgroundColor: BW.surface,
    borderTopLeftRadius: 16,
    borderTopRightRadius: 16,
    padding: 16,
    maxHeight: "85%",
  },
  modalHeader: {
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "center",
    marginBottom: 12,
  },
  errorBanner: {
    backgroundColor: BW.dangerSurface,
    padding: 12,
    borderRadius: 8,
    marginBottom: 12,
  },
  modalScroll: {
    maxHeight: 400,
  },
  modalScrollContent: {
    paddingBottom: 16,
  },
  modalSection: {
    gap: 16,
  },
  modalLabel: {
    marginBottom: 4,
  },
  selectRow: {
    flexDirection: "row",
    flexWrap: "wrap",
    gap: 8,
  },
  typeChip: {
    paddingHorizontal: 12,
    paddingVertical: 8,
    borderRadius: 20,
    borderWidth: 1,
    borderColor: BW.border,
    backgroundColor: BW.surface,
  },
  typeChipActive: {
    backgroundColor: BW.danger,
    borderColor: BW.danger,
  },
  modalActions: {
    flexDirection: "row",
    justifyContent: "flex-end",
    gap: 12,
    marginTop: 16,
    paddingTop: 12,
    borderTopWidth: 1,
    borderTopColor: BW.border,
  },
});
