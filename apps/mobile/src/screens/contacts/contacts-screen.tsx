import { Ionicons } from "@expo/vector-icons";
import { zodResolver } from "@hookform/resolvers/zod";
import { isKeepInTouchDue, toDateString } from "@spine/core";
import type { ContactInteractionChannel, ContactPayload } from "@spine/types";
import { useEffect, useMemo, useState } from "react";
import { Controller, useForm } from "react-hook-form";
import {
  Alert,
  Modal,
  Pressable,
  Text as RNText,
  ScrollView,
  StyleSheet,
  TextInput,
  View,
} from "react-native";
import { z } from "zod";
import { BOTTOM_DOCK_CLEARANCE } from "../../components/bottom-tab-bar";
import {
  BulkActionBar,
  type Selection,
  SelectionCheckbox,
  bulkDeleteMessage,
  clearSelection,
  emptySelection,
  orderedSelection,
  pruneSelection,
  toggleSelection,
} from "../../components/bulk-actions";
import { DataToolbar, type SortOption } from "../../components/data-toolbar";
import { ModalSafeArea, Screen, SectionLabel } from "../../components/primitives";
import { Badge, Button, Card, ErrorBanner, HeroBanner, Input, Text } from "../../components/ui";
import { type CrmItem, useCareerCrmStore } from "../../state/career-crm-store";
import { TABULAR_NUMS, useThemePalette, useThemedStyles } from "../../theme/bw";
import { getModuleAccent } from "../../theme/module-accents";
import type { ThemePalette } from "../../theme/themes";

const contactSchema = z.object({
  name: z.string().trim().min(1, "Name is required").max(120),
  company: z.string().max(120),
  role: z.string().max(120),
  email: z.string().max(200),
  phone: z.string().max(40),
  keepInTouchDays: z.string().max(4),
});

type ContactValues = z.infer<typeof contactSchema>;
type ContactsSortField = "name" | "last_contacted_date";

const CONTACTS_SORT_OPTIONS: readonly SortOption<ContactsSortField>[] = [
  { field: "name", label: "Name" },
  { field: "last_contacted_date", label: "Last interaction" },
];

function sortContactItems(
  list: CrmItem<ContactPayload>[],
  field: ContactsSortField,
  dir: "asc" | "desc",
): CrmItem<ContactPayload>[] {
  const sorted = [...list];
  sorted.sort((a, b) => {
    let cmp = 0;
    if (field === "name") {
      cmp = a.payload.name.localeCompare(b.payload.name);
    } else {
      cmp = (a.payload.last_contacted_date ?? "").localeCompare(
        b.payload.last_contacted_date ?? "",
      );
    }
    return dir === "asc" ? cmp : -cmp;
  });
  return sorted;
}

export function ContactsScreen() {
  const palette = useThemePalette();
  const styles = useThemedStyles(createStyles);

  const {
    contacts,
    interactions,
    loading,
    error,
    loadCareerCrm,
    clearError,
    createContact,
    logInteraction,
    deleteContact,
  } = useCareerCrmStore();

  const [searchQuery, setSearchQuery] = useState("");
  const [sortField, setSortField] = useState<ContactsSortField>("name");
  const [sortDir, setSortDir] = useState<"asc" | "desc">("asc");
  const [addOpen, setAddOpen] = useState(false);
  const [logTargetId, setLogTargetId] = useState<string | null>(null);
  const [logChannel, setLogChannel] = useState<ContactInteractionChannel>("CALL");
  const [logSummary, setLogSummary] = useState("");
  const [selectionMode, setSelectionMode] = useState(false);
  const [selection, setSelection] = useState<Selection>(emptySelection());

  useEffect(() => {
    void loadCareerCrm();
  }, [loadCareerCrm]);

  const form = useForm<ContactValues>({
    resolver: zodResolver(contactSchema),
    defaultValues: { name: "", company: "", role: "", email: "", phone: "", keepInTouchDays: "30" },
    mode: "onSubmit",
  });

  const todayIso = toDateString();
  const dueCount = useMemo(
    () => contacts.filter((c) => isKeepInTouchDue(c.payload, todayIso)).length,
    [contacts, todayIso],
  );

  const filtered = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    const bySearch = q
      ? contacts.filter(
          (c) =>
            c.payload.name.toLowerCase().includes(q) ||
            c.payload.company.toLowerCase().includes(q) ||
            c.payload.role.toLowerCase().includes(q) ||
            c.payload.email.toLowerCase().includes(q),
        )
      : contacts;
    return sortContactItems(bySearch, sortField, sortDir);
  }, [contacts, searchQuery, sortField, sortDir]);

  const visibleContactIds = useMemo(() => filtered.map((c) => c.id), [filtered]);

  useEffect(() => {
    if (selectionMode) {
      setSelection((prev) => pruneSelection(prev, visibleContactIds));
    }
  }, [selectionMode, visibleContactIds]);

  const exitSelectionMode = () => {
    setSelectionMode(false);
    setSelection(clearSelection());
  };

  function confirmBulkDelete(ids: string[]) {
    if (ids.length === 0) return;
    const message = bulkDeleteMessage(ids.length, "contact");
    Alert.alert(message.title, message.body, [
      { text: "Cancel", style: "cancel" },
      {
        text: "Delete",
        style: "destructive",
        onPress: () => {
          for (const id of ids) void deleteContact(id);
          exitSelectionMode();
        },
      },
    ]);
  }

  return (
    <Screen
      contentStyle={{ paddingBottom: BOTTOM_DOCK_CLEARANCE }}
      refreshing={loading}
      onRefresh={loadCareerCrm}
    >
      <View style={styles.container}>
        <HeroBanner
          kicker="Personal CRM"
          title={`${contacts.length} Contacts`}
          accentColor={getModuleAccent("contacts", palette.isDark).fg}
          right={
            <Pressable onPress={() => setAddOpen(true)} style={styles.heroAddBtn} hitSlop={8}>
              <Ionicons name="add" size={20} color={palette.invertedBg} />
            </Pressable>
          }
          metrics={[
            { label: "People", value: `${contacts.length}` },
            { label: "Nudges Due", value: `${dueCount}` },
            { label: "Logs", value: `${interactions.length}` },
          ]}
        />

        {filtered.length > 0 || selectionMode ? (
          <View style={styles.selectRow}>
            <Button
              label={selectionMode ? "Cancel" : "Select"}
              size="sm"
              variant="outline"
              onPress={() => (selectionMode ? exitSelectionMode() : setSelectionMode(true))}
            />
          </View>
        ) : null}

        <ErrorBanner message={error} onRetry={() => void loadCareerCrm()} onDismiss={clearError} />

        <DataToolbar<ContactsSortField>
          searchQuery={searchQuery}
          onSearchChange={setSearchQuery}
          searchPlaceholder="Search people, companies..."
          facets={[]}
          onToggleFacet={() => {}}
          sortField={sortField}
          sortDir={sortDir}
          sortOptions={CONTACTS_SORT_OPTIONS}
          onSortChange={(field, dir) => {
            setSortField(field);
            setSortDir(dir);
          }}
          onResetAll={() => {
            setSearchQuery("");
            setSortField("name");
            setSortDir("asc");
          }}
        />

        {filtered.length === 0 ? (
          <Card style={styles.emptyCard}>
            <Text variant="subtitle">No Contacts Yet</Text>
            <Text variant="muted">
              Keep track of people, interaction logs, birthdays, and periodic keep-in-touch nudges.
            </Text>
            <Button label="+ Add Contact" onPress={() => setAddOpen(true)} />
          </Card>
        ) : (
          filtered.map((c) => {
            const due = isKeepInTouchDue(c.payload, todayIso);
            const count = interactions.filter((i) => i.payload.contact_id === c.id).length;
            return (
              <Pressable
                key={c.id}
                onPress={
                  selectionMode
                    ? () => setSelection((prev) => toggleSelection(prev, c.id))
                    : undefined
                }
                onLongPress={() => {
                  if (!selectionMode) setSelectionMode(true);
                  setSelection((prev) => toggleSelection(prev, c.id));
                }}
              >
                <Card style={styles.card}>
                  <View style={styles.rowBetween}>
                    {selectionMode ? (
                      <SelectionCheckbox
                        selected={selection.has(c.id)}
                        onToggle={() => setSelection((prev) => toggleSelection(prev, c.id))}
                        label={c.payload.name}
                      />
                    ) : null}
                    <View style={styles.flex}>
                      <RNText style={styles.name}>{c.payload.name}</RNText>
                      {c.payload.company || c.payload.role ? (
                        <RNText style={styles.meta}>
                          {[c.payload.role, c.payload.company].filter(Boolean).join(" · ")}
                        </RNText>
                      ) : null}
                    </View>
                    {due ? <Badge label="Reach Out" inverted /> : <Badge label={`${count} logs`} />}
                  </View>
                  <RNText style={styles.meta}>
                    Last contact: {c.payload.last_contacted_date ?? "Never"}
                  </RNText>
                  {!selectionMode ? (
                    <View style={styles.actions}>
                      <Button
                        label="+ Log Interaction"
                        size="sm"
                        onPress={() => setLogTargetId(c.id)}
                      />
                      <Pressable
                        onPress={() =>
                          Alert.alert("Delete Contact?", `Remove ${c.payload.name}?`, [
                            { text: "Cancel", style: "cancel" },
                            {
                              text: "Delete",
                              style: "destructive",
                              onPress: () => void deleteContact(c.id),
                            },
                          ])
                        }
                        hitSlop={8}
                        accessibilityRole="button"
                        accessibilityLabel={`Delete ${c.payload.name}`}
                      >
                        <Ionicons name="trash-outline" size={18} color={palette.danger} />
                      </Pressable>
                    </View>
                  ) : null}
                </Card>
              </Pressable>
            );
          })
        )}
      </View>

      <Modal
        visible={addOpen}
        animationType="slide"
        presentationStyle="pageSheet"
        onRequestClose={() => setAddOpen(false)}
      >
        <ModalSafeArea style={styles.modalRoot}>
          <View style={styles.modalHeader}>
            <Pressable onPress={() => setAddOpen(false)} hitSlop={8}>
              <Text variant="muted">Cancel</Text>
            </Pressable>
            <Text variant="subtitle">Add Contact</Text>
            <Button
              label="Save"
              size="sm"
              onPress={() =>
                void form.handleSubmit(async (v) => {
                  await createContact({
                    name: v.name,
                    company: v.company,
                    role: v.role,
                    email: v.email,
                    phone: v.phone,
                    keepInTouchDays: Number(v.keepInTouchDays) || 30,
                  });
                  form.reset();
                  setAddOpen(false);
                })()
              }
            />
          </View>
          <ScrollView contentContainerStyle={styles.modalBody} keyboardShouldPersistTaps="handled">
            <Controller
              control={form.control}
              name="name"
              render={({ field }) => (
                <Input
                  label="Full Name"
                  value={field.value}
                  onChangeText={field.onChange}
                  placeholder="e.g. Aarav Mehta"
                  error={form.formState.errors.name?.message}
                />
              )}
            />
            <Controller
              control={form.control}
              name="company"
              render={({ field }) => (
                <Input label="Company" value={field.value} onChangeText={field.onChange} />
              )}
            />
            <Controller
              control={form.control}
              name="role"
              render={({ field }) => (
                <Input label="Role" value={field.value} onChangeText={field.onChange} />
              )}
            />
            <Controller
              control={form.control}
              name="email"
              render={({ field }) => (
                <Input
                  label="Email"
                  value={field.value}
                  onChangeText={field.onChange}
                  keyboardType="email-address"
                  autoCapitalize="none"
                />
              )}
            />
            <Controller
              control={form.control}
              name="phone"
              render={({ field }) => (
                <Input
                  label="Phone"
                  value={field.value}
                  onChangeText={field.onChange}
                  keyboardType="phone-pad"
                  placeholder="+91 ..."
                />
              )}
            />
            <Controller
              control={form.control}
              name="keepInTouchDays"
              render={({ field }) => (
                <Input
                  label="Keep-in-touch interval (days)"
                  value={field.value}
                  onChangeText={field.onChange}
                  keyboardType="numeric"
                />
              )}
            />
          </ScrollView>
        </ModalSafeArea>
      </Modal>

      <Modal
        visible={logTargetId !== null}
        animationType="slide"
        presentationStyle="pageSheet"
        onRequestClose={() => setLogTargetId(null)}
      >
        <ModalSafeArea style={styles.modalRoot}>
          <View style={styles.modalHeader}>
            <Pressable onPress={() => setLogTargetId(null)} hitSlop={8}>
              <Text variant="muted">Cancel</Text>
            </Pressable>
            <Text variant="subtitle">Log Interaction</Text>
            <Button
              label="Save"
              size="sm"
              onPress={() => {
                if (!logTargetId || !logSummary.trim()) return;
                void logInteraction({
                  contactId: logTargetId,
                  interactionDate: todayIso,
                  channel: logChannel,
                  summary: logSummary.trim(),
                });
                setLogSummary("");
                setLogTargetId(null);
              }}
            />
          </View>
          <View style={styles.modalBody}>
            <SectionLabel label="Channel" />
            <View style={styles.channelRow}>
              {(["CALL", "EMAIL", "MEETING", "MESSAGE"] as const).map((ch) => (
                <Pressable
                  key={ch}
                  onPress={() => setLogChannel(ch)}
                  style={[styles.chChip, logChannel === ch && styles.chChipActive]}
                >
                  <RNText style={[styles.chText, logChannel === ch && styles.chTextActive]}>
                    {ch}
                  </RNText>
                </Pressable>
              ))}
            </View>
            <TextInput
              value={logSummary}
              onChangeText={setLogSummary}
              placeholder="What did you talk about?"
              placeholderTextColor={palette.fgSubtle}
              multiline
              style={[styles.textInput, { minHeight: 100, paddingTop: 10 }]}
            />
          </View>
        </ModalSafeArea>
      </Modal>

      {selectionMode ? (
        <BulkActionBar
          count={selection.size}
          noun="contact"
          onExit={exitSelectionMode}
          actions={[
            {
              key: "delete",
              label: "Delete",
              destructive: true,
              onPress: () => confirmBulkDelete(orderedSelection(selection, visibleContactIds)),
            },
          ]}
        />
      ) : null}
    </Screen>
  );
}

const createStyles = (palette: ThemePalette) =>
  StyleSheet.create({
    flex: { flex: 1 },
    container: { gap: 14 },
    selectRow: { flexDirection: "row", justifyContent: "flex-end" },
    heroAddBtn: {
      width: 34,
      height: 34,
      borderRadius: 17,
      backgroundColor: palette.invertedFg,
      alignItems: "center",
      justifyContent: "center",
    },
    emptyCard: { gap: 10, alignItems: "flex-start" },
    card: { gap: 6 },
    rowBetween: {
      flexDirection: "row",
      alignItems: "center",
      justifyContent: "space-between",
      gap: 8,
    },
    name: { fontSize: 15.5, fontWeight: "700", color: palette.fg },
    meta: { fontSize: 12, color: palette.fgMuted, ...TABULAR_NUMS },
    actions: { flexDirection: "row", alignItems: "center", gap: 10, marginTop: 4 },
    modalRoot: { flex: 1, backgroundColor: palette.bg },
    modalHeader: {
      flexDirection: "row",
      alignItems: "center",
      justifyContent: "space-between",
      paddingHorizontal: 16,
      paddingVertical: 12,
      borderBottomWidth: StyleSheet.hairlineWidth,
      borderBottomColor: palette.border,
      backgroundColor: palette.surface,
    },
    modalBody: { padding: 16, gap: 12 },
    channelRow: { flexDirection: "row", gap: 6 },
    chChip: {
      flex: 1,
      paddingVertical: 7,
      borderRadius: 8,
      borderWidth: 1,
      borderColor: palette.border,
      backgroundColor: palette.surfaceAlt,
      alignItems: "center",
    },
    chChipActive: { backgroundColor: palette.invertedBg, borderColor: palette.invertedBg },
    chText: { fontSize: 11, fontWeight: "700", color: palette.fgMuted },
    chTextActive: { color: palette.invertedFg },
    textInput: {
      paddingHorizontal: 12,
      borderRadius: 10,
      borderWidth: 1,
      borderColor: palette.border,
      backgroundColor: palette.surface,
      fontSize: 14,
      color: palette.fg,
    },
  });
