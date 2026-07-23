import { useState } from "react";
import { Pressable, Text as RNText, StyleSheet, View } from "react-native";
import { ListGroup, ListRow, SectionLabel } from "../components/primitives";
import { Badge, Button, Card, Input, Text } from "../components/ui";
import { MODULE_CATALOG } from "../schemas/inbox-schemas";
import { useAuthStore } from "../state/auth-store";
import { useInboxStore } from "../state/inbox-store";
import { useSyncStore } from "../state/sync-store";
import { BW } from "../theme/bw";

function getGreeting(hour: number): string {
  if (hour < 12) return "Good morning";
  if (hour < 17) return "Good afternoon";
  return "Good evening";
}

function formatTodayDate(date: Date): string {
  return date.toLocaleDateString(undefined, {
    weekday: "long",
    month: "short",
    day: "numeric",
  });
}

export function TodayView({ onOpenInbox }: { onOpenInbox: () => void }) {
  const { displayName, enabledModules, setRoute, setReturnRouteAfterModules } = useAuthStore();
  const { counts, saving, captureItem } = useInboxStore();
  const { status: syncStatus, pendingCount, syncNow } = useSyncStore();

  const [quickText, setQuickText] = useState("");
  const [quickError, setQuickError] = useState<string | null>(null);

  const now = new Date();
  const greeting = getGreeting(now.getHours());

  async function handleQuickCapture() {
    const trimmed = quickText.trim();
    if (!trimmed) {
      setQuickError("Type a thought, task, or link to capture");
      return;
    }
    setQuickError(null);
    const created = await captureItem({ raw_text: trimmed });
    if (created) {
      setQuickText("");
    }
  }

  const syncLabel =
    syncStatus === "syncing"
      ? "Syncing..."
      : syncStatus === "error"
        ? "Sync error"
        : pendingCount > 0
          ? `${pendingCount} pending`
          : "Synced";

  const activeModuleEntries = enabledModules
    .filter((id) => id !== "today")
    .map((id) => MODULE_CATALOG[id])
    .filter((entry): entry is NonNullable<typeof entry> => Boolean(entry));

  return (
    <View style={styles.container}>
      <View style={styles.headerRow}>
        <View style={styles.headerText}>
          <Text variant="title">
            {greeting}, {displayName || "Owner"}
          </Text>
          <Text variant="muted">{formatTodayDate(now)}</Text>
        </View>
        <Pressable onPress={() => void syncNow()} hitSlop={8}>
          <Badge label={syncLabel} inverted={pendingCount > 0 || syncStatus === "error"} />
        </Pressable>
      </View>

      <Card>
        <View style={styles.captureHeader}>
          <Text variant="subtitle">Quick Capture</Text>
          <Pressable onPress={onOpenInbox} hitSlop={8}>
            <RNText style={styles.linkText}>Full Inbox</RNText>
          </Pressable>
        </View>
        <Input
          value={quickText}
          onChangeText={(text) => {
            setQuickText(text);
            if (quickError) setQuickError(null);
          }}
          placeholder="Thought, URL, or reminder..."
          autoCapitalize="sentences"
          error={quickError ?? undefined}
          onSubmitEditing={() => void handleQuickCapture()}
          returnKeyType="done"
        />
        <Button
          label={saving ? "Capturing..." : "+ Capture to Inbox"}
          disabled={saving}
          onPress={() => void handleQuickCapture()}
        />
      </Card>

      <SectionLabel label="Universal Inbox" />
      <ListGroup>
        <ListRow
          label="Pending Triage"
          subtitle={
            counts.pending === 0
              ? "Inbox zero — everything triaged"
              : `${counts.pending} item${counts.pending === 1 ? "" : "s"} waiting for triage`
          }
          value={`${counts.pending}`}
          chevron
          isLast
          onPress={onOpenInbox}
        />
      </ListGroup>

      <SectionLabel label="Active Modules" />
      {activeModuleEntries.length === 0 ? (
        <Card>
          <Text variant="muted">No domain modules enabled yet.</Text>
          <Button
            label="Choose Modules"
            variant="outline"
            onPress={() => {
              setReturnRouteAfterModules("authenticated");
              setRoute("module_onboarding");
            }}
          />
        </Card>
      ) : (
        <ListGroup>
          {activeModuleEntries.map((mod, idx) => (
            <ListRow
              key={mod.id}
              label={mod.name}
              subtitle={mod.description}
              value={mod.phase}
              mono
              isLast={idx === activeModuleEntries.length - 1}
            />
          ))}
        </ListGroup>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  container: { gap: 14 },
  headerRow: {
    flexDirection: "row",
    alignItems: "flex-start",
    justifyContent: "space-between",
    gap: 12,
  },
  headerText: { flex: 1, gap: 2 },
  captureHeader: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
  },
  linkText: {
    fontSize: 13,
    fontWeight: "600",
    color: BW.fg,
    textDecorationLine: "underline",
  },
});
