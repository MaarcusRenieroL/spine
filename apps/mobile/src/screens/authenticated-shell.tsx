import { useRouter } from "expo-router";
import { useEffect } from "react";
import { StyleSheet } from "react-native";
import { BOTTOM_DOCK_CLEARANCE } from "../components/bottom-tab-bar";
import { Screen } from "../components/primitives";
import { useAuthStore } from "../state/auth-store";
import { useInboxStore } from "../state/inbox-store";
import { TodayView } from "./today-screen";

export function AuthenticatedShell() {
  const router = useRouter();
  const loadInbox = useInboxStore((s) => s.loadInbox);
  const hydrating = useAuthStore((s) => s.hydrating);
  const userId = useAuthStore((s) => s.user?.id ?? null);

  useEffect(() => {
    if (hydrating || !userId) return;
    void loadInbox();
  }, [hydrating, userId, loadInbox]);

  return (
    <Screen contentStyle={styles.scrollPad}>
      <TodayView
        onOpenInbox={() => router.push("/inbox")}
        onOpenConflicts={() => router.push("/sync-conflicts")}
      />
    </Screen>
  );
}

const styles = StyleSheet.create({
  scrollPad: { paddingBottom: BOTTOM_DOCK_CLEARANCE },
});
