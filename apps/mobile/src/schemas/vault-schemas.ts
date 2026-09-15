import { z } from "zod";

export const vaultSetupSchema = z
  .object({
    masterPassword: z.string().min(8, "Master Password must be at least 8 characters"),
    confirmPassword: z.string().min(1, "Confirm your Master Password"),
  })
  .refine((val) => val.masterPassword === val.confirmPassword, {
    path: ["confirmPassword"],
    message: "Master Passwords do not match",
  });

export type VaultSetupValues = z.infer<typeof vaultSetupSchema>;

export const vaultUnlockSchema = z.object({
  masterPassword: z.string().min(1, "Enter your Vault Master Password"),
});

export type VaultUnlockValues = z.infer<typeof vaultUnlockSchema>;

export const vaultChangeMasterSchema = z
  .object({
    currentPassword: z.string().min(1, "Enter your current Master Password"),
    newPassword: z.string().min(8, "New Master Password must be at least 8 characters"),
    confirmNewPassword: z.string().min(1, "Confirm your new Master Password"),
  })
  .refine((val) => val.newPassword !== val.currentPassword, {
    path: ["newPassword"],
    message: "New Master Password must differ from current password",
  })
  .refine((val) => val.newPassword === val.confirmNewPassword, {
    path: ["confirmNewPassword"],
    message: "New Master Passwords do not match",
  });

export type VaultChangeMasterValues = z.infer<typeof vaultChangeMasterSchema>;

export const vaultRecoverSchema = z
  .object({
    recoveryKey: z
      .string()
      .trim()
      .refine(
        (val) => val.split(/\s+/).filter(Boolean).length === 24,
        "Enter all 24 words of your Vault Recovery Key",
      ),
    newPassword: z.string().min(8, "New Master Password must be at least 8 characters"),
    confirmNewPassword: z.string().min(1, "Confirm your new Master Password"),
  })
  .refine((val) => val.newPassword === val.confirmNewPassword, {
    path: ["confirmNewPassword"],
    message: "New Master Passwords do not match",
  });

export type VaultRecoverValues = z.infer<typeof vaultRecoverSchema>;
