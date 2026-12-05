import { useLocalSearchParams } from "expo-router";
import { SettingsScreen, type SettingsSection } from "../../src/screens/settings-screen";

const VALID_SECTIONS = new Set<SettingsSection>([
  "appearance",
  "remote-mac",
  "jarvis",
  "account",
  "notifications",
  "backup",
]);

export default function SettingsSectionRoute() {
  const { section } = useLocalSearchParams<{ section: string }>();
  const validSection =
    section && VALID_SECTIONS.has(section as SettingsSection)
      ? (section as SettingsSection)
      : undefined;
  return <SettingsScreen section={validSection} />;
}
