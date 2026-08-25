import { describe, expect, it } from "vitest";
import {
  vaultChangeMasterSchema,
  vaultRecoverSchema,
  vaultSetupSchema,
  vaultUnlockSchema,
} from "../schemas/vault-schemas.js";

describe("@spine/mobile vault schemas", () => {
  it("validates vault setup and unlock schemas", () => {
    expect(
      vaultSetupSchema.safeParse({
        masterPassword: "VaultPassword#1",
        confirmPassword: "VaultPassword#1",
      }).success,
    ).toBe(true);

    expect(
      vaultSetupSchema.safeParse({
        masterPassword: "short",
        confirmPassword: "short",
      }).success,
    ).toBe(false);

    expect(
      vaultSetupSchema.safeParse({
        masterPassword: "VaultPassword#1",
        confirmPassword: "MismatchPassword#2",
      }).success,
    ).toBe(false);

    expect(vaultUnlockSchema.safeParse({ masterPassword: "" }).success).toBe(false);
    expect(vaultUnlockSchema.safeParse({ masterPassword: "secret" }).success).toBe(true);
  });

  it("validates change master password and 24-word recovery schemas", () => {
    expect(
      vaultChangeMasterSchema.safeParse({
        currentPassword: "OldPassword#1",
        newPassword: "OldPassword#1",
        confirmNewPassword: "OldPassword#1",
      }).success,
    ).toBe(false);

    expect(
      vaultChangeMasterSchema.safeParse({
        currentPassword: "OldPassword#1",
        newPassword: "NewPassword#2",
        confirmNewPassword: "NewPassword#2",
      }).success,
    ).toBe(true);

    const twentyFourWords = Array.from({ length: 24 }, (_, i) => `word${i}`).join(" ");
    expect(
      vaultRecoverSchema.safeParse({
        recoveryKey: twentyFourWords,
        newPassword: "RecoveredPassword#1",
        confirmNewPassword: "RecoveredPassword#1",
      }).success,
    ).toBe(true);

    expect(
      vaultRecoverSchema.safeParse({
        recoveryKey: "only three words",
        newPassword: "RecoveredPassword#1",
        confirmNewPassword: "RecoveredPassword#1",
      }).success,
    ).toBe(false);
  });
});
