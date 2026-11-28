import { z } from "zod";

function isPositiveMoney(val: string): boolean {
  const n = Number(val.trim());
  return Number.isFinite(n) && n > 0;
}

function isNonNegativeMoney(val: string): boolean {
  if (!val.trim()) return true;
  const n = Number(val.trim());
  return Number.isFinite(n) && n >= 0;
}

export const positiveAmountString = z
  .string()
  .trim()
  .min(1, "Amount is required")
  .refine(isPositiveMoney, { message: "Enter an amount greater than 0" });

export const optionalNonNegativeAmountString = z
  .string()
  .trim()
  .refine(isNonNegativeMoney, { message: "Enter a valid non-negative amount" });

export const financeAccountFormSchema = z.object({
  accName: z.string().trim().min(1, "Account name is required").max(120),
  accType: z.enum(["ASSET", "LIABILITY", "INCOME", "EXPENSE", "EQUITY"]),
  accSubType: z.string().min(1),
  accBalance: z
    .string()
    .trim()
    .refine((v) => !v || Number.isFinite(Number(v)), { message: "Enter a valid number" }),
  accCreditLimit: optionalNonNegativeAmountString,
  accInstitution: z.string().trim().max(120),
  accLast4: z
    .string()
    .trim()
    .refine((v) => !v || /^\d{4}$/.test(v), { message: "Enter 4 digits" }),
  accUpiId: z.string().trim().max(120),
});
export type FinanceAccountFormValues = z.infer<typeof financeAccountFormSchema>;

export const financeTransactionFormSchema = z
  .object({
    txKind: z.enum(["EXPENSE", "INCOME", "TRANSFER"]),
    txAccountId: z.string().min(1, "Select an account"),
    txCounterpartyId: z.string(),
    txAmount: positiveAmountString,
    txMerchant: z.string().trim().max(160),
    txCategory: z.string().trim().max(80),
    txNote: z.string().trim().max(500),
    txDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/, "Use YYYY-MM-DD"),
    txSplitMode: z.boolean(),
    txSplits: z.array(
      z.object({
        category: z.string().trim(),
        amount: z.string().trim(),
      }),
    ),
  })
  .superRefine((v, ctx) => {
    if (v.txKind === "TRANSFER") {
      if (!v.txCounterpartyId) {
        ctx.addIssue({
          code: z.ZodIssueCode.custom,
          path: ["txCounterpartyId"],
          message: "Select destination account",
        });
      } else if (v.txCounterpartyId === v.txAccountId) {
        ctx.addIssue({
          code: z.ZodIssueCode.custom,
          path: ["txCounterpartyId"],
          message: "Source and destination accounts must differ",
        });
      }
    }
    if (v.txKind !== "TRANSFER" && v.txSplitMode) {
      const total = Number(v.txAmount);
      const validSplits = v.txSplits.filter((s) => s.category.trim() || s.amount.trim());
      if (validSplits.length === 0) {
        ctx.addIssue({
          code: z.ZodIssueCode.custom,
          path: ["txSplits"],
          message: "Add at least one split line",
        });
        return;
      }
      let splitSum = 0;
      for (const s of validSplits) {
        const amt = Number(s.amount);
        if (!s.category.trim() || !Number.isFinite(amt) || amt <= 0) {
          ctx.addIssue({
            code: z.ZodIssueCode.custom,
            path: ["txSplits"],
            message: "Each split needs a category and amount > 0",
          });
          return;
        }
        splitSum += amt;
      }
      if (Number.isFinite(total) && Math.abs(splitSum - total) > 0.01) {
        ctx.addIssue({
          code: z.ZodIssueCode.custom,
          path: ["txSplits"],
          message: `Split total (₹${splitSum.toFixed(2)}) must equal ₹${total.toFixed(2)}`,
        });
      }
    }
  });
export type FinanceTransactionFormValues = z.infer<typeof financeTransactionFormSchema>;

export const financeBudgetFormSchema = z.object({
  budgetCategory: z.string().trim().min(1, "Category is required").max(80),
  budgetPeriod: z.enum(["MONTHLY", "QUARTERLY", "YEARLY"]),
  budgetAmount: positiveAmountString,
  budgetAlertPct: z
    .string()
    .trim()
    .refine(
      (v) => {
        const n = Number(v);
        return Number.isFinite(n) && n >= 1 && n <= 100;
      },
      { message: "Alert % must be 1–100" },
    ),
  budgetRollover: z.boolean(),
});
export type FinanceBudgetFormValues = z.infer<typeof financeBudgetFormSchema>;

export const financeCreditCardFormSchema = z
  .object({
    cardAccountId: z.string(),
    cardNewName: z.string().trim().max(120),
    cardNewLimit: positiveAmountString,
    cardStatementDay: z
      .string()
      .trim()
      .refine((v) => {
        const n = Number(v);
        return Number.isInteger(n) && n >= 1 && n <= 28;
      }, "Day 1–28"),
    cardDueDay: z
      .string()
      .trim()
      .refine((v) => {
        const n = Number(v);
        return Number.isInteger(n) && n >= 1 && n <= 28;
      }, "Day 1–28"),
    cardRewardProgram: z.string().trim().max(120),
  })
  .superRefine((v, ctx) => {
    if (v.cardAccountId === "__new__" && !v.cardNewName.trim()) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ["cardNewName"],
        message: "Card name is required",
      });
    }
  });
export type FinanceCreditCardFormValues = z.infer<typeof financeCreditCardFormSchema>;

export const financeLoanFormSchema = z
  .object({
    loanAccountId: z.string(),
    loanNewName: z.string().trim().max(120),
    loanPrincipal: positiveAmountString,
    loanRatePct: z
      .string()
      .trim()
      .refine((v) => Number.isFinite(Number(v)) && Number(v) >= 0 && Number(v) <= 100, {
        message: "Rate must be 0–100%",
      }),
    loanTenure: z
      .string()
      .trim()
      .refine((v) => Number.isInteger(Number(v)) && Number(v) >= 1 && Number(v) <= 600, {
        message: "Tenure must be 1–600 months",
      }),
    loanEmi: positiveAmountString,
    loanNextDue: z.string().regex(/^\d{4}-\d{2}-\d{2}$/, "Use YYYY-MM-DD"),
  })
  .superRefine((v, ctx) => {
    if (v.loanAccountId === "__new__" && !v.loanNewName.trim()) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ["loanNewName"],
        message: "Loan name is required",
      });
    }
  });
export type FinanceLoanFormValues = z.infer<typeof financeLoanFormSchema>;

export const financeSubscriptionFormSchema = z.object({
  subName: z.string().trim().min(1, "Subscription name is required").max(120),
  subMerchant: z.string().trim().max(120),
  subAmount: positiveAmountString,
  subFrequency: z.enum(["DAILY", "WEEKLY", "MONTHLY", "QUARTERLY", "YEARLY"]),
  subBillingDay: z
    .string()
    .trim()
    .refine((v) => {
      const n = Number(v);
      return Number.isInteger(n) && n >= 1 && n <= 28;
    }, "Day 1–28"),
  subCategory: z.string().trim().min(1, "Category is required").max(80),
  subAccountId: z.string(),
});
export type FinanceSubscriptionFormValues = z.infer<typeof financeSubscriptionFormSchema>;

export const financeRuleFormSchema = z
  .object({
    ruleName: z.string().trim().min(1, "Rule name is required").max(120),
    rulePriority: z
      .string()
      .trim()
      .refine((v) => Number.isInteger(Number(v)) && Number(v) >= 0 && Number(v) <= 9999, {
        message: "Priority 0–9999",
      }),
    ruleMatchMerchant: z.string().trim().max(120),
    ruleMatchNote: z.string().trim().max(120),
    ruleSetCategory: z.string().trim().min(1, "Target category is required").max(80),
    ruleSetTags: z.string().trim().max(200),
  })
  .superRefine((v, ctx) => {
    if (!v.ruleMatchMerchant.trim() && !v.ruleMatchNote.trim()) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ["ruleMatchMerchant"],
        message: "Provide merchant pattern or note keyword",
      });
    }
  });
export type FinanceRuleFormValues = z.infer<typeof financeRuleFormSchema>;

export const financeIouFormSchema = z.object({
  iouPerson: z.string().trim().min(1, "Person name is required").max(120),
  iouDirection: z.enum(["LENT", "BORROWED"]),
  iouAmount: positiveAmountString,
  iouDueDate: z
    .string()
    .trim()
    .refine((v) => !v || /^\d{4}-\d{2}-\d{2}$/.test(v), { message: "Use YYYY-MM-DD" }),
  iouNote: z.string().trim().max(300),
  iouBlockingAlert: z.boolean(),
});
export type FinanceIouFormValues = z.infer<typeof financeIouFormSchema>;

export const splitwiseAddPersonSchema = z.object({
  newPersonName: z.string().trim().min(1, "Enter person name").max(80),
});
export type SplitwiseAddPersonValues = z.infer<typeof splitwiseAddPersonSchema>;

export const splitwiseExpenseSchema = z
  .object({
    expTitle: z.string().trim().min(1, "Expense title is required").max(120),
    expAmount: positiveAmountString,
    expPaidBy: z.string().min(1, "Select who paid"),
    expMode: z.enum(["EQUAL", "EXACT", "PERCENT"]),
    selectedParticipants: z.array(z.string()).min(1, "Select at least one participant"),
    customValues: z.record(z.string()),
  })
  .superRefine((v, ctx) => {
    if (v.expMode === "EXACT") {
      const total = Number(v.expAmount);
      const sum = v.selectedParticipants.reduce(
        (acc, p) => acc + (Number(v.customValues[p] ?? "0") || 0),
        0,
      );
      if (Math.abs(sum - total) > 0.01) {
        ctx.addIssue({
          code: z.ZodIssueCode.custom,
          path: ["customValues"],
          message: `Exact split (₹${sum.toFixed(2)}) must equal ₹${total.toFixed(2)}`,
        });
      }
    } else if (v.expMode === "PERCENT") {
      const sum = v.selectedParticipants.reduce(
        (acc, p) => acc + (Number(v.customValues[p] ?? "0") || 0),
        0,
      );
      if (Math.abs(sum - 100) > 0.01) {
        ctx.addIssue({
          code: z.ZodIssueCode.custom,
          path: ["customValues"],
          message: `Percent split (${sum.toFixed(1)}%) must total 100%`,
        });
      }
    }
  });
export type SplitwiseExpenseValues = z.infer<typeof splitwiseExpenseSchema>;

export const financePaymentFormSchema = z.object({
  fromAccountId: z.string().min(1, "Select payment account"),
  amount: positiveAmountString,
});
export type FinancePaymentFormValues = z.infer<typeof financePaymentFormSchema>;

export const financeSettleIouSchema = z.object({
  settleAmount: positiveAmountString,
});
export type FinanceSettleIouValues = z.infer<typeof financeSettleIouSchema>;

export const financeCsvImportSchema = z.object({
  csvAccountId: z.string().min(1, "Select account"),
  csvText: z.string().trim().min(1, "Paste CSV statement rows"),
});
export type FinanceCsvImportValues = z.infer<typeof financeCsvImportSchema>;

export const financeAlertParseSchema = z.object({
  alertAccountId: z.string().min(1, "Select account"),
  alertSource: z.enum(["SMS", "EMAIL", "SHORTCUTS"]),
  alertText: z.string().trim().min(1, "Paste bank or UPI alert text"),
});
export type FinanceAlertParseValues = z.infer<typeof financeAlertParseSchema>;

export const financePdfImportSchema = z.object({
  pdfAccountId: z.string().min(1, "Select account"),
  pdfPassword: z.string().max(120),
});
export type FinancePdfImportValues = z.infer<typeof financePdfImportSchema>;
