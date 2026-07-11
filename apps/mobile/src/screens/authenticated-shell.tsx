import { StyleSheet, View } from "react-native";
import { ListGroup, ListRow, Screen, SectionLabel } from "../components/primitives";
import { Badge, Button, Card, Text } from "../components/ui";
import { useAuthStore } from "../state/auth-store";
import { BW } from "../theme/bw";

export function AuthenticatedShell() {
  const {
    displayName,
    email,
    twoFactorEnabled,
    biometricEnabled,
    enabledModules,
    setRoute,
    setReturnRouteAfterModules,
    signOut,
  } = useAuthStore();

  return (
    <Screen
      footer={
        <View style={styles.footerStack}>
          <Button label="Settings" variant="outline" onPress={() => setRoute("settings")} />
          <Button label="Sign Out" onPress={() => void signOut()} />
        </View>
      }
    >
      <View style={styles.topRow}>
        <View style={styles.brandRow}>
          <View style={styles.logoSmall}>
            <Text style={styles.logoText}>S</Text>
          </View>
          <Text variant="subtitle">Spine</Text>
        </View>
        <Badge label="Signed In" inverted />
      </View>

      <Card>
        <Text variant="title">Welcome, {displayName || "Owner"}</Text>
        <Text variant="muted">{email}</Text>
      </Card>

      <SectionLabel label="Account Status" />
      <ListGroup>
        <ListRow label="Two-Factor Auth" value={twoFactorEnabled ? "Enabled" : "Off"} />
        <ListRow label="Face ID" value={biometricEnabled ? "Enabled" : "Off"} />
        <ListRow
          label="Active Modules"
          value={`${enabledModules.length} selected`}
          chevron
          onPress={() => {
            setReturnRouteAfterModules("authenticated");
            setRoute("module_onboarding");
          }}
        />
        <ListRow
          label="Settings"
          value="General, Theme"
          chevron
          isLast
          onPress={() => setRoute("settings")}
        />
      </ListGroup>
    </Screen>
  );
}

const styles = StyleSheet.create({
  topRow: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    marginBottom: 4,
  },
  brandRow: { flexDirection: "row", alignItems: "center", gap: 10 },
  logoSmall: {
    width: 30,
    height: 30,
    borderRadius: 8,
    backgroundColor: BW.invertedBg,
    alignItems: "center",
    justifyContent: "center",
  },
  logoText: { color: BW.invertedFg, fontSize: 14, fontWeight: "800" },
  footerStack: { gap: 10 },
});
