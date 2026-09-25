import { StatusBar } from "expo-status-bar";
import { useEffect } from "react";
import { AppState, StyleSheet, Text, View } from "react-native";
import { SafeAreaProvider } from "react-native-safe-area-context";
import { BlockingAlertGate } from "./components/blocking-alert-gate";
import { PageTransition } from "./components/motion";
import { AuthenticatedShell } from "./screens/authenticated-shell";
import { AutomationsScreen } from "./screens/automations-screen";
import { BiometricLockScreen } from "./screens/biometric-lock-screen";
import { BiometricsSetupScreen } from "./screens/biometrics-setup-screen";
import { ChangeMasterPasswordScreen } from "./screens/change-master-password-screen";
import { ChangePasswordScreen } from "./screens/change-password-screen";
import { ForgotPasswordScreen } from "./screens/forgot-password-screen";
import { ModuleOnboardingScreen } from "./screens/module-onboarding-screen";
import { OwnerSetupScreen } from "./screens/owner-setup-screen";
import { RecoveryKeyScreen } from "./screens/recovery-key-screen";
import { ResetPasswordScreen } from "./screens/reset-password-screen";
import { SessionsScreen } from "./screens/sessions-screen";
import { SettingsScreen } from "./screens/settings-screen";
import { SignInScreen } from "./screens/sign-in-screen";
import { TwoFactorScreen } from "./screens/two-factor-screen";
import { TwoFactorSettingsScreen } from "./screens/two-factor-settings-screen";
import { TwoFactorSetupScreen } from "./screens/two-factor-setup-screen";
import { VaultSecurityScreen } from "./screens/vault-security-screen";
import { WelcomeScreen } from "./screens/welcome-screen";
import { useAlertStore } from "./state/alert-store";
import { useAuthStore } from "./state/auth-store";
import { useVaultKeyStore } from "./state/vault-key-store";
import { BW } from "./theme/bw";

export function App() {
  const route = useAuthStore((s) => s.route);
  const hydrating = useAuthStore((s) => s.hydrating);
  const hydrateSession = useAuthStore((s) => s.hydrateSession);

  useEffect(() => {
    void hydrateSession();
  }, [hydrateSession]);

  useEffect(() => {
    if (route === "authenticated") {
      void useAlertStore.getState().loadAlerts();
    }
  }, [route]);

  useEffect(() => {
    const sub = AppState.addEventListener("change", (nextState) => {
      if (nextState === "background") {
        useVaultKeyStore.getState().lockVault();
      }
    });
    return () => sub.remove();
  }, []);

  if (hydrating) {
    return (
      <SafeAreaProvider>
        <StatusBar style="dark" />
        <View style={styles.splash}>
          <View style={styles.logoBox}>
            <Text style={styles.logoText}>S</Text>
          </View>
        </View>
      </SafeAreaProvider>
    );
  }

  return (
    <SafeAreaProvider>
      <StatusBar style="dark" />
      <PageTransition key={route} offsetX={12} duration={200} style={{ flex: 1 }}>
        {route === "welcome" ? <WelcomeScreen /> : null}
        {route === "owner_setup" ? <OwnerSetupScreen /> : null}
        {route === "two_factor_setup" ? <TwoFactorSetupScreen /> : null}
        {route === "recovery_key" ? <RecoveryKeyScreen /> : null}
        {route === "biometrics_setup" ? <BiometricsSetupScreen /> : null}
        {route === "module_onboarding" ? <ModuleOnboardingScreen /> : null}
        {route === "sign_in" ? <SignInScreen /> : null}
        {route === "two_factor" ? <TwoFactorScreen /> : null}
        {route === "forgot_password" ? <ForgotPasswordScreen /> : null}
        {route === "reset_password" ? <ResetPasswordScreen /> : null}
        {route === "biometric_lock" ? <BiometricLockScreen /> : null}
        {route === "authenticated" ? <AuthenticatedShell /> : null}
        {route === "settings" ? <SettingsScreen /> : null}
        {route === "two_factor_settings" ? <TwoFactorSettingsScreen /> : null}
        {route === "change_password" ? <ChangePasswordScreen /> : null}
        {route === "change_master_password" ? <ChangeMasterPasswordScreen /> : null}
        {route === "sessions_settings" ? <SessionsScreen /> : null}
        {route === "vault_security" ? <VaultSecurityScreen /> : null}
        {route === "automations" ? <AutomationsScreen /> : null}
      </PageTransition>
      <BlockingAlertGate />
    </SafeAreaProvider>
  );
}

const styles = StyleSheet.create({
  splash: {
    flex: 1,
    backgroundColor: BW.bg,
    alignItems: "center",
    justifyContent: "center",
  },
  logoBox: {
    width: 64,
    height: 64,
    borderRadius: 18,
    backgroundColor: BW.invertedBg,
    alignItems: "center",
    justifyContent: "center",
  },
  logoText: { color: BW.invertedFg, fontSize: 28, fontWeight: "800" },
});
