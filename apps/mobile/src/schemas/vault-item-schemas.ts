import { VaultItemTypeSchema } from "@spine/types";
import { z } from "zod";

export const vaultItemEditorSchema = z
  .object({
    itemType: VaultItemTypeSchema,
    title: z.string().trim().min(1, "Title is required").max(160),
    vaultName: z.string().trim().min(1, "Vault name is required").max(60),
    tagsText: z.string(),
    notes: z.string(),
    expiryInput: z
      .string()
      .trim()
      .refine((v) => !v || /^\d{4}-\d{2}-\d{2}$/.test(v), {
        message: "Use YYYY-MM-DD format",
      }),
    rotationDays: z.string(),
    isFavorite: z.boolean(),
    travelHidden: z.boolean(),

    // LOGIN
    username: z.string(),
    email: z.string(),
    password: z.string(),
    urlsText: z.string(),
    totpSecret: z.string(),

    // CARD
    cardholderName: z.string(),
    cardNumber: z.string(),
    cardBrand: z.string(),
    expMonth: z.string(),
    expYear: z.string(),
    cvv: z.string(),
    pin: z.string(),

    // BANK_ACCOUNT
    bankName: z.string(),
    accountNumber: z.string(),
    ifsc: z.string(),
    upiId: z.string(),
    customerId: z.string(),

    // IDENTITY
    fullName: z.string(),
    phone: z.string(),
    dob: z.string(),
    address: z.string(),

    // DEV_SECRET
    secretKind: z.string(),
    secretValue: z.string(),
    publicKey: z.string(),
    host: z.string(),

    // WIFI
    ssid: z.string(),
    wifiPassword: z.string(),
    wifiSecurity: z.enum(["WPA", "WEP", "nopass"]),

    // DOCUMENT
    documentKind: z.string(),
    documentNumber: z.string(),
    issuedDate: z.string(),
    issuer: z.string(),

    // RECOVERY_CODES
    serviceName: z.string(),
    recoveryCodesText: z.string(),

    // PASSKEY
    rpId: z.string(),
    credentialId: z.string(),
    userHandle: z.string(),
  })
  .superRefine((v, ctx) => {
    if (v.itemType === "CARD") {
      if (!v.cardNumber.trim()) {
        ctx.addIssue({
          code: z.ZodIssueCode.custom,
          path: ["cardNumber"],
          message: "Card number is required",
        });
      }
      if (v.expMonth.trim()) {
        const m = Number(v.expMonth.trim());
        if (!Number.isInteger(m) || m < 1 || m > 12) {
          ctx.addIssue({
            code: z.ZodIssueCode.custom,
            path: ["expMonth"],
            message: "Month must be 1–12",
          });
        }
      }
      if (v.expYear.trim()) {
        const y = Number(v.expYear.trim());
        if (!Number.isInteger(y) || y < 2000 || y > 2100) {
          ctx.addIssue({
            code: z.ZodIssueCode.custom,
            path: ["expYear"],
            message: "Enter a 4-digit year",
          });
        }
      }
    }
    if (v.itemType === "LOGIN" && !v.username.trim() && !v.email.trim()) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ["username"],
        message: "Enter a username or email",
      });
    }
    if (v.itemType === "WIFI" && !v.ssid.trim()) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ["ssid"],
        message: "Network SSID is required",
      });
    }
    if (v.itemType === "DEV_SECRET" && !v.secretValue.trim()) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ["secretValue"],
        message: "Secret value is required",
      });
    }
    if (v.itemType === "BANK_ACCOUNT" && !v.bankName.trim()) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ["bankName"],
        message: "Bank name is required",
      });
    }
    if (v.itemType === "RECOVERY_CODES" && !v.recoveryCodesText.trim()) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ["recoveryCodesText"],
        message: "Enter at least one recovery code",
      });
    }
  });

export type VaultItemEditorValues = z.infer<typeof vaultItemEditorSchema>;
