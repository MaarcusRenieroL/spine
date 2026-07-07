import { z } from "zod";

export const AppearanceThemeSchema = z.enum(["light", "dark", "system"]);
export type AppearanceTheme = z.infer<typeof AppearanceThemeSchema>;

export const AuthUserSchema = z.object({
  id: z.string(),
  email: z.string().email(),
  name: z.string().nullable(),
  two_factor_enabled: z.boolean(),
  biometric_enabled: z.boolean(),
  enabled_modules: z.array(z.string()),
  appearance_theme: AppearanceThemeSchema,
  created_at_ms: z.number().int(),
  updated_at_ms: z.number().int(),
});

export type AuthUser = z.infer<typeof AuthUserSchema>;

export const AuthSessionSchema = z.object({
  id: z.string(),
  user_id: z.string(),
  family_id: z.string(),
  expires_at_ms: z.number().int(),
  created_at_ms: z.number().int(),
});

export type AuthSession = z.infer<typeof AuthSessionSchema>;

export const AuthTokensSchema = z.object({
  access_token: z.string(),
  refresh_token: z.string(),
  token_type: z.literal("Bearer"),
  expires_in_secs: z.number().int().positive(),
});

export type AuthTokens = z.infer<typeof AuthTokensSchema>;

export const SignUpEmailRequestSchema = z.object({
  name: z.string().trim().min(1).max(128).optional(),
  email: z.string().trim().email(),
  password: z.string().min(8).max(256),
});

export type SignUpEmailRequest = z.infer<typeof SignUpEmailRequestSchema>;

export const SignUpEmailResponseSchema = z.object({
  user: AuthUserSchema,
  session: AuthSessionSchema,
  tokens: AuthTokensSchema,
  recovery_key: z.string(),
  backup_codes: z.array(z.string()),
  totp_setup: z.object({
    secret: z.string(),
    otpauth_uri: z.string(),
  }),
});

export type SignUpEmailResponse = z.infer<typeof SignUpEmailResponseSchema>;

export const SignInEmailRequestSchema = z.object({
  email: z.string().trim().email(),
  password: z.string().min(1).max(256),
});

export type SignInEmailRequest = z.infer<typeof SignInEmailRequestSchema>;

export const SignInResponseSchema = z.union([
  z.object({
    two_factor_required: z.literal(false),
    user: AuthUserSchema,
    session: AuthSessionSchema,
    tokens: AuthTokensSchema,
  }),
  z.object({
    two_factor_required: z.literal(true),
    two_factor_ticket: z.string(),
  }),
]);

export type SignInResponse = z.infer<typeof SignInResponseSchema>;

export const RefreshTokenRequestSchema = z.object({
  refresh_token: z.string().min(1),
});

export type RefreshTokenRequest = z.infer<typeof RefreshTokenRequestSchema>;

export const AuthSessionResponseSchema = z.object({
  user: AuthUserSchema,
  session: AuthSessionSchema,
});

export type AuthSessionResponse = z.infer<typeof AuthSessionResponseSchema>;

export const TotpConfirmRequestSchema = z.object({
  code: z.string().trim().length(6),
});

export type TotpConfirmRequest = z.infer<typeof TotpConfirmRequestSchema>;

export const TotpVerifyRequestSchema = z.object({
  two_factor_ticket: z.string().min(1),
  code: z.string().trim().length(6),
});

export type TotpVerifyRequest = z.infer<typeof TotpVerifyRequestSchema>;

export const BackupCodeVerifyRequestSchema = z.object({
  two_factor_ticket: z.string().min(1),
  code: z.string().trim().min(4),
});

export type BackupCodeVerifyRequest = z.infer<typeof BackupCodeVerifyRequestSchema>;

export const ForgotPasswordVerifyRequestSchema = z.object({
  email: z.string().trim().email(),
  method: z.enum(["recovery", "backup"]),
  credential: z.string().trim().min(1),
});

export type ForgotPasswordVerifyRequest = z.infer<typeof ForgotPasswordVerifyRequestSchema>;

export const ForgotPasswordVerifyResponseSchema = z.object({
  reset_ticket: z.string(),
});

export type ForgotPasswordVerifyResponse = z.infer<typeof ForgotPasswordVerifyResponseSchema>;

export const ResetPasswordRequestSchema = z.object({
  reset_ticket: z.string().min(1),
  new_password: z.string().min(8).max(256),
});

export type ResetPasswordRequest = z.infer<typeof ResetPasswordRequestSchema>;

export const UpdateSettingsRequestSchema = z.object({
  name: z.string().trim().min(1).max(128).optional(),
  biometric_enabled: z.boolean().optional(),
  enabled_modules: z.array(z.string()).optional(),
  appearance_theme: AppearanceThemeSchema.optional(),
});

export type UpdateSettingsRequest = z.infer<typeof UpdateSettingsRequestSchema>;

export const AuthStatusResponseSchema = z.object({
  owner_exists: z.boolean(),
});

export type AuthStatusResponse = z.infer<typeof AuthStatusResponseSchema>;

export const ChangePasswordRequestSchema = z.object({
  current_password: z.string().min(1).max(256),
  new_password: z.string().min(8).max(256),
});

export type ChangePasswordRequest = z.infer<typeof ChangePasswordRequestSchema>;

export const PasswordConfirmRequestSchema = z.object({
  password: z.string().min(1).max(256),
});

export type PasswordConfirmRequest = z.infer<typeof PasswordConfirmRequestSchema>;

export const ActiveSessionItemSchema = AuthSessionSchema.extend({
  is_current: z.boolean(),
});

export type ActiveSessionItem = z.infer<typeof ActiveSessionItemSchema>;

export const ListSessionsResponseSchema = z.object({
  sessions: z.array(ActiveSessionItemSchema),
});

export type ListSessionsResponse = z.infer<typeof ListSessionsResponseSchema>;
