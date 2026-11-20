export type SplitMode = "EQUAL" | "EXACT" | "PERCENT";

export interface SplitExpenseInput {
  id: string;
  title: string;
  amount_paise: number;
  paid_by: string;
  mode: SplitMode;
  participants: string[];
  exact_shares_paise?: Record<string, number>;
  percent_shares?: Record<string, number>;
}

export interface SplitTransfer {
  from: string;
  to: string;
  amount_paise: number;
}

export interface SplitSummary {
  total_spent_paise: number;
  balances_paise: Record<string, number>;
  transfers: SplitTransfer[];
}

export function computeExpenseShares(expense: SplitExpenseInput): Record<string, number> {
  const total = Math.round(expense.amount_paise);
  if (total <= 0) {
    throw new Error("Expense amount must be greater than zero.");
  }
  const uniqueParticipants = Array.from(new Set(expense.participants));
  if (uniqueParticipants.length === 0) {
    throw new Error("Select at least one participant to split with.");
  }

  const shares: Record<string, number> = {};

  if (expense.mode === "EQUAL") {
    const n = uniqueParticipants.length;
    const base = Math.floor(total / n);
    const remainder = total % n;
    for (let i = 0; i < n; i++) {
      const p = uniqueParticipants[i]!;
      shares[p] = base + (i < remainder ? 1 : 0);
    }
    return shares;
  }

  if (expense.mode === "EXACT") {
    let sum = 0;
    for (const p of uniqueParticipants) {
      const val = Math.round(expense.exact_shares_paise?.[p] ?? 0);
      if (val < 0) throw new Error(`Share for ${p} cannot be negative.`);
      shares[p] = val;
      sum += val;
    }
    if (sum !== total) {
      throw new Error(
        `Exact shares (${(sum / 100).toFixed(2)}) must equal total (${(total / 100).toFixed(2)}).`,
      );
    }
    return shares;
  }

  // PERCENT mode
  let pctSum = 0;
  for (const p of uniqueParticipants) {
    const pct = expense.percent_shares?.[p] ?? 0;
    if (pct < 0) throw new Error(`Percentage for ${p} cannot be negative.`);
    pctSum += pct;
  }
  if (Math.abs(pctSum - 100) > 0.01) {
    throw new Error(`Percentages must add up to 100% (currently ${pctSum.toFixed(1)}%).`);
  }

  let allocated = 0;
  for (let i = 0; i < uniqueParticipants.length; i++) {
    const p = uniqueParticipants[i]!;
    if (i === uniqueParticipants.length - 1) {
      shares[p] = total - allocated;
    } else {
      const pct = expense.percent_shares?.[p] ?? 0;
      const share = Math.round((total * pct) / 100);
      shares[p] = share;
      allocated += share;
    }
  }
  return shares;
}

export function simplifySplitDebts(
  participants: readonly string[],
  expenses: readonly SplitExpenseInput[],
): SplitSummary {
  const balances: Record<string, number> = {};
  for (const p of participants) {
    balances[p] = 0;
  }

  let totalSpent = 0;
  for (const exp of expenses) {
    const amount = Math.round(exp.amount_paise);
    totalSpent += amount;
    balances[exp.paid_by] = (balances[exp.paid_by] ?? 0) + amount;

    const shares = computeExpenseShares(exp);
    for (const [person, share] of Object.entries(shares)) {
      balances[person] = (balances[person] ?? 0) - share;
    }
  }

  const debtors: Array<{ name: string; amount: number }> = [];
  const creditors: Array<{ name: string; amount: number }> = [];

  for (const [name, bal] of Object.entries(balances)) {
    if (bal < 0) debtors.push({ name, amount: -bal });
    else if (bal > 0) creditors.push({ name, amount: bal });
  }

  debtors.sort((a, b) => b.amount - a.amount);
  creditors.sort((a, b) => b.amount - a.amount);

  const transfers: SplitTransfer[] = [];
  let di = 0;
  let ci = 0;

  while (di < debtors.length && ci < creditors.length) {
    const debtor = debtors[di]!;
    const creditor = creditors[ci]!;
    const settle = Math.min(debtor.amount, creditor.amount);

    if (settle > 0) {
      transfers.push({
        from: debtor.name,
        to: creditor.name,
        amount_paise: settle,
      });
    }

    debtor.amount -= settle;
    creditor.amount -= settle;
    if (debtor.amount === 0) di += 1;
    if (creditor.amount === 0) ci += 1;
  }

  return {
    total_spent_paise: totalSpent,
    balances_paise: balances,
    transfers,
  };
}
