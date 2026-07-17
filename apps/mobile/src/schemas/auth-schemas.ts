import { z } from "zod";

const strongPasswordSchema = z
  .string()
  .min(8, "Password must be at least 8 characters")
  .regex(/\d/, "Include at least 1 number")
  .regex(/[a-z]/, "Include at least 1 lowercase letter")
  .regex(/[A-Z]/, "Include at least 1 uppercase letter")
  .regex(/[^A-Za-z0-9]/, "Include at least 1 special character");

export const createAccountSchema = z
  .object({
    name: z.string().trim().min(1, "Name is required"),
    email: z.string().trim().email("Enter a valid email address"),
    password: strongPasswordSchema,
    confirmPassword: z.string().min(1, "Please confirm your password"),
  })
  .refine((data) => data.password === data.confirmPassword, {
    message: "Passwords do not match",
    path: ["confirmPassword"],
  });

export type CreateAccountValues = z.infer<typeof createAccountSchema>;

export const signInSchema = z.object({
  email: z.string().trim().email("Enter a valid email address"),
  password: z.string().min(1, "Password is required"),
});

export type SignInValues = z.infer<typeof signInSchema>;

export const twoFactorTotpSchema = z.object({
  code: z
    .string()
    .trim()
    .regex(/^\d{6}$/, "Enter the 6-digit code from your authenticator"),
});

export const twoFactorBackupSchema = z.object({
  code: z.string().trim().min(8, "Enter a valid backup code (e.g. A7K9-M2P4)"),
});

export const forgotPasswordRecoveryKeySchema = z.object({
  email: z.string().trim().email("Enter a valid email address"),
  recoveryKey: z
    .string()
    .trim()
    .refine((val) => val.split(/\s+/).filter(Boolean).length === 24, {
      message: "Enter all 24 words of your recovery key",
    }),
});

export const forgotPasswordBackupCodeSchema = z.object({
  email: z.string().trim().email("Enter a valid email address"),
  backupCode: z.string().trim().min(8, "Enter a valid backup code (e.g. A7K9-M2P4)"),
});

export const resetPasswordSchema = z
  .object({
    newPassword: strongPasswordSchema,
    confirmPassword: z.string().min(1, "Please confirm your new password"),
  })
  .refine((data) => data.newPassword === data.confirmPassword, {
    message: "Passwords do not match",
    path: ["confirmPassword"],
  });

export type ResetPasswordValues = z.infer<typeof resetPasswordSchema>;

export const changePasswordSchema = z
  .object({
    currentPassword: z.string().min(1, "Current password is required"),
    newPassword: strongPasswordSchema,
    confirmPassword: z.string().min(1, "Please confirm your new password"),
  })
  .refine((data) => data.newPassword === data.confirmPassword, {
    message: "Passwords do not match",
    path: ["confirmPassword"],
  });

export type ChangePasswordValues = z.infer<typeof changePasswordSchema>;

export const passwordConfirmSchema = z.object({
  password: z.string().min(1, "Current password is required"),
});

export type PasswordConfirmValues = z.infer<typeof passwordConfirmSchema>;
