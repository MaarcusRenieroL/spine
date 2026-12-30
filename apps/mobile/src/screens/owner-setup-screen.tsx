import { zodResolver } from "@hookform/resolvers/zod";
import { useRouter } from "expo-router";
import { Controller, useForm } from "react-hook-form";
import { Text as RNText, StyleSheet, View } from "react-native";
import { HudCard } from "../components/hud";
import { OnboardingProgressBar } from "../components/onboarding/onboarding-progress-bar";
import { NavHeader, Screen, SectionLabel } from "../components/primitives";
import { Button, Input, PasswordStrengthInput, Text } from "../components/ui";
import { type CreateAccountValues, createAccountSchema } from "../schemas/auth-schemas";
import { useAuthStore } from "../state/auth-store";
import { useThemePalette, useThemedStyles } from "../theme/bw";
import { getModuleAccent } from "../theme/module-accents";
import type { ThemePalette } from "../theme/themes";

export function OwnerSetupScreen() {
  const palette = useThemePalette();
  const todayAccent = getModuleAccent("today", palette.isDark).fg;
  const styles = useThemedStyles(createStyles);
  const { loading, apiError, createAccount } = useAuthStore();
  const router = useRouter();

  const {
    control,
    handleSubmit,
    formState: { errors, isValid, touchedFields, isSubmitted },
  } = useForm<CreateAccountValues>({
    resolver: zodResolver(createAccountSchema),
    defaultValues: {
      name: "",
      email: "",
      password: "",
      confirmPassword: "",
    },
    mode: "onTouched",
  });

  async function onSubmit(values: CreateAccountValues) {
    await createAccount({
      name: values.name,
      email: values.email,
      accountPassword: values.password,
    });
  }

  return (
    <Screen
      header={<NavHeader title="Create Account" onBack={() => router.back()} />}
      footer={
        <Button
          label={loading ? "Creating Account..." : "Create Account"}
          variant="accent"
          loading={loading}
          disabled={!isValid}
          onPress={handleSubmit(onSubmit)}
        />
      }
    >
      <OnboardingProgressBar step={1} totalSteps={6} label="Account" />
      <View style={styles.intro}>
        <Text variant="title">Create your Spine account</Text>
        <Text variant="muted">
          Your server locks to a single owner. Next, secure your account with 2FA.
        </Text>
      </View>

      {apiError ? (
        <View style={styles.errorBanner}>
          <RNText style={styles.errorBannerText}>{apiError}</RNText>
        </View>
      ) : null}

      <SectionLabel label="Account Details" />
      <HudCard accent={todayAccent}>
        <Controller
          control={control}
          name="name"
          render={({ field: { value, onChange, onBlur } }) => (
            <Input
              label="Name"
              value={value}
              onChangeText={onChange}
              onBlur={onBlur}
              placeholder="Your name"
              error={touchedFields.name || isSubmitted ? errors.name?.message : undefined}
            />
          )}
        />

        <Controller
          control={control}
          name="email"
          render={({ field: { value, onChange, onBlur } }) => (
            <Input
              label="Email"
              value={value}
              onChangeText={onChange}
              onBlur={onBlur}
              keyboardType="email-address"
              placeholder="you@domain.com"
              error={touchedFields.email || isSubmitted ? errors.email?.message : undefined}
            />
          )}
        />

        <Controller
          control={control}
          name="password"
          render={({ field: { value, onChange, onBlur } }) => (
            <PasswordStrengthInput
              label="Account Password"
              value={value}
              onChangeText={onChange}
              onBlur={onBlur}
              placeholder="Create a strong password"
              error={touchedFields.password || isSubmitted ? errors.password?.message : undefined}
            />
          )}
        />

        <Controller
          control={control}
          name="confirmPassword"
          render={({ field: { value, onChange, onBlur } }) => (
            <Input
              label="Confirm Password"
              value={value}
              onChangeText={onChange}
              onBlur={onBlur}
              placeholder="Re-enter your password"
              secureTextEntry
              error={
                touchedFields.confirmPassword || isSubmitted
                  ? errors.confirmPassword?.message
                  : undefined
              }
            />
          )}
        />
      </HudCard>
    </Screen>
  );
}

const createStyles = (palette: ThemePalette) =>
  StyleSheet.create({
    stepText: { color: palette.fgMuted, fontSize: 12.5, fontWeight: "500" },
    intro: { gap: 4, marginBottom: 4 },
    errorBanner: {
      backgroundColor: palette.dangerSurface,
      borderWidth: 1,
      borderColor: palette.danger,
      borderRadius: 10,
      padding: 12,
    },
    errorBannerText: { color: palette.danger, fontSize: 13, fontWeight: "500" },
  });
