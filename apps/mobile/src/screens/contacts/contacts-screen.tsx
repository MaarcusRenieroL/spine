import { Ionicons } from "@expo/vector-icons";
import { zodResolver } from "@hookform/resolvers/zod";
import { isKeepInTouchDue, toDateString } from "@spine/core";
import type {
  ContactInteractionChannel,
  ContactInteractionPayload,
  ContactPayload,
} from "@spine/types";
import { useEffect, useMemo, useState } from "react";
import { Controller, useForm } from "react-hook-form";
import { Alert, Pressable, Text as RNText, StyleSheet, TextInput, View } from "react-native";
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
import {
  BottomSheet,
  CellText,
  ChipRow,
  type DataColumn,
  DataTable,
  HudCard,
  HudEmpty,
  HudHero,
  type TableDensity,
  type TableSort,
} from "../../components/hud";
import { Screen, SectionLabel, SegmentedControl } from "../../components/primitives";
import { Badge, Button, ErrorBanner, Input } from "../../components/ui";
import { type CrmItem, useCareerCrmStore } from "../../state/career-crm-store";
import { useXpStore } from "../../state/xp-store";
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
type ContactCadenceFilter = "ALL" | "DUE" | "ON_TRACK";

const CONTACTS_SORT_OPTIONS: readonly SortOption<ContactsSortField>[] = [
  { field: "name", label: "Name" },
  { field: "last_contacted_date", label: "Last interaction" },
];

const CHANNEL_OPTIONS: readonly { value: ContactInteractionChannel; label: string }[] = [
  { value: "CALL", label: "Call" },
  { value: "EMAIL", label: "Email" },
  { value: "MEETING", label: "Meeting" },
  { value: "MESSAGE", label: "Message" },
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
  const accent = getModuleAccent("contacts", palette.isDark).fg;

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
  const { summary: xpSummary, loadXp } = useXpStore();

  const [view, setView] = useState<"CONTACTS" | "LOGS">("CONTACTS");
  const [cadenceFilter, setCadenceFilter] = useState<ContactCadenceFilter>("ALL");
  const [searchQuery, setSearchQuery] = useState("");
  const [sortField, setSortField] = useState<ContactsSortField>("name");
  const [sortDir, setSortDir] = useState<"asc" | "desc">("asc");
  const [logDensity, setLogDensity] = useState<TableDensity>("comfortable");
  const [logSort, setLogSort] = useState<TableSort>({ key: "date", dir: "desc" });
  const [addOpen, setAddOpen] = useState(false);
  const [logTargetId, setLogTargetId] = useState<string | null>(null);
  const [logChannel, setLogChannel] = useState<ContactInteractionChannel>("CALL");
  const [logSummary, setLogSummary] = useState("");
  const [selectionMode, setSelectionMode] = useState(false);
  const [selection, setSelection] = useState<Selection>(emptySelection());

  useEffect(() => {
    void loadCareerCrm();
    void loadXp();
  }, [loadCareerCrm, loadXp]);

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

  const cadenceOptions = useMemo<{ value: ContactCadenceFilter; label: string }[]>(
    () => [
      { value: "ALL", label: `All (${contacts.length})` },
      { value: "DUE", label: `Reach Out (${dueCount})` },
      { value: "ON_TRACK", label: `On Track (${contacts.length - dueCount})` },
    ],
    [contacts.length, dueCount],
  );

  const filtered = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    const byCadence =
      cadenceFilter === "DUE"
        ? contacts.filter((c) => isKeepInTouchDue(c.payload, todayIso))
        : cadenceFilter === "ON_TRACK"
          ? contacts.filter((c) => !isKeepInTouchDue(c.payload, todayIso))
          : contacts;
    const bySearch = q
      ? byCadence.filter(
          (c) =>
            c.payload.name.toLowerCase().includes(q) ||
            c.payload.company.toLowerCase().includes(q) ||
            c.payload.role.toLowerCase().includes(q) ||
            c.payload.email.toLowerCase().includes(q),
        )
      : byCadence;
    return sortContactItems(bySearch, sortField, sortDir);
  }, [contacts, cadenceFilter, todayIso, searchQuery, sortField, sortDir]);

  const contactNameById = useMemo(
    () => new Map(contacts.map((c) => [c.id, c.payload.name])),
    [contacts],
  );

  const sortedInteractions = useMemo(() => {
    const list = [...interactions];
    list.sort((a, b) => {
      let cmp = 0;
      if (logSort.key === "contact") {
        const na = contactNameById.get(a.payload.contact_id) ?? "";
        const nb = contactNameById.get(b.payload.contact_id) ?? "";
        cmp = na.localeCompare(nb);
      } else if (logSort.key === "channel") {
        cmp = a.payload.channel.localeCompare(b.payload.channel);
      } else {
        cmp = a.payload.interaction_date.localeCompare(b.payload.interaction_date);
      }
      return logSort.dir === "asc" ? cmp : -cmp;
    });
    return list;
  }, [interactions, logSort, contactNameById]);

  const logColumns = useMemo<DataColumn<CrmItem<ContactInteractionPayload>>[]>(
    () => [
      {
        key: "contact",
        label: "Contact",
        sortable: true,
        render: (row) => (
          <View style={styles.cellStack}>
            <CellText>{contactNameById.get(row.payload.contact_id) ?? "Unknown"}</CellText>
            <RNText style={styles.cellSub} numberOfLines={1}>
              {row.payload.summary}
            </RNText>
          </View>
        ),
      },
      {
        key: "channel",
        label: "Via",
        width: 74,
        sortable: true,
        render: (row) => (
          <CellText mono color={accent}>
            {row.payload.channel}
          </CellText>
        ),
      },
      {
        key: "date",
        label: "Date",
        width: 88,
        align: "right",
        sortable: true,
        render: (row) => (
          <CellText mono muted>
            {row.payload.interaction_date}
          </CellText>
        ),
      },
    ],
    [contactNameById, accent, styles.cellStack, styles.cellSub],
  );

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

  const submitContact = form.handleSubmit(async (v) => {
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
  });

  function submitInteraction() {
    if (!logTargetId || !logSummary.trim()) return;
    void logInteraction({
      contactId: logTargetId,
      interactionDate: todayIso,
      channel: logChannel,
      summary: logSummary.trim(),
    });
    setLogSummary("");
    setLogTargetId(null);
  }

  return (
    <Screen
      contentStyle={{ paddingBottom: BOTTOM_DOCK_CLEARANCE }}
      refreshing={loading}
      onRefresh={loadCareerCrm}
    >
      <View style={styles.container}>
        <HudHero
          kicker="Personal CRM"
          title={`${contacts.length} Contacts`}
          summary={xpSummary}
          accent={accent}
          right={
            <Pressable
              onPress={() => setAddOpen(true)}
              style={[styles.heroAddBtn, { backgroundColor: accent }]}
              hitSlop={8}
              accessibilityLabel="Add contact"
            >
              <Ionicons name="add" size={20} color={palette.accentFg} />
            </Pressable>
          }
          stats={[
            { label: "People", value: `${contacts.length}` },
            {
              label: "Nudges Due",
              value: `${dueCount}`,
              color: dueCount > 0 ? palette.warning : undefined,
            },
            { label: "Logs", value: `${interactions.length}` },
          ]}
        />

        <ErrorBanner message={error} onRetry={() => void loadCareerCrm()} onDismiss={clearError} />

        <SegmentedControl<"CONTACTS" | "LOGS">
          value={view}
          onChange={(next) => {
            setView(next);
            if (next !== "CONTACTS" && selectionMode) exitSelectionMode();
          }}
          options={[
            { value: "CONTACTS", label: "Contacts" },
            { value: "LOGS", label: "Interaction Log" },
          ]}
        />

        {view === "CONTACTS" ? (
          <>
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
                setCadenceFilter("ALL");
                setSortField("name");
                setSortDir("asc");
              }}
            />

            <ChipRow
              options={cadenceOptions}
              value={cadenceFilter}
              onChange={setCadenceFilter}
              accent={accent}
            />

            {filtered.length === 0 ? (
              <HudEmpty
                icon="people-outline"
                title="No Contacts Yet"
                hint="Keep track of people, interaction logs, birthdays, and periodic keep-in-touch nudges."
                action={
                  <Button label="+ Add Contact" variant="accent" onPress={() => setAddOpen(true)} />
                }
              />
            ) : (
              filtered.map((c) => {
                const due = isKeepInTouchDue(c.payload, todayIso);
                const count = interactions.filter((i) => i.payload.contact_id === c.id).length;
                return (
                  <HudCard
                    key={c.id}
                    accent={due ? palette.warning : accent}
                    onPress={
                      selectionMode
                        ? () => setSelection((prev) => toggleSelection(prev, c.id))
                        : undefined
                    }
                    onLongPress={() => {
                      if (!selectionMode) setSelectionMode(true);
                      setSelection((prev) => toggleSelection(prev, c.id));
                    }}
                    style={styles.card}
                  >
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
                      {due ? (
                        <Badge label="Reach Out" inverted />
                      ) : (
                        <Badge label={`${count} logs`} />
                      )}
                    </View>
                    <RNText style={styles.meta}>
                      Last contact: {c.payload.last_contacted_date ?? "Never"}
                    </RNText>
                    {!selectionMode ? (
                      <View style={styles.actions}>
                        <Button
                          label="+ Log Interaction"
                          size="sm"
                          variant="accent"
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
                  </HudCard>
                );
              })
            )}
          </>
        ) : sortedInteractions.length === 0 ? (
          <HudEmpty
            icon="chatbubbles-outline"
            title="No Interactions Logged"
            hint="Tap + Log Interaction on any contact to record a call, email, meeting, or message."
          />
        ) : (
          <DataTable
            title="Interaction History"
            rows={sortedInteractions}
            columns={logColumns}
            rowKey={(r) => r.id}
            density={logDensity}
            onDensityChange={setLogDensity}
            sort={logSort}
            onSortChange={setLogSort}
          />
        )}
      </View>

      <BottomSheet
        visible={addOpen}
        title="Add Contact"
        subtitle="Save person & keep-in-touch cadence"
        onClose={() => setAddOpen(false)}
        tall
        footer={
          <Button label="Save Contact" variant="accent" onPress={() => void submitContact()} />
        }
      >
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
      </BottomSheet>

      <BottomSheet
        visible={logTargetId !== null}
        title="Log Interaction"
        subtitle={logTargetId ? contactNameById.get(logTargetId) : undefined}
        onClose={() => setLogTargetId(null)}
        footer={<Button label="Save Log" variant="accent" onPress={submitInteraction} />}
      >
        <SectionLabel label="Channel" />
        <ChipRow
          options={CHANNEL_OPTIONS}
          value={logChannel}
          onChange={setLogChannel}
          accent={accent}
        />
        <TextInput
          value={logSummary}
          onChangeText={setLogSummary}
          placeholder="What did you talk about?"
          placeholderTextColor={palette.fgSubtle}
          multiline
          style={[styles.textInput, { minHeight: 100, paddingTop: 10 }]}
        />
      </BottomSheet>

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
      alignItems: "center",
      justifyContent: "center",
    },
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
    cellStack: { gap: 1 },
    cellSub: { fontSize: 11.5, color: palette.fgMuted },
    textInput: {
      paddingHorizontal: 12,
      borderRadius: 12,
      borderWidth: 1,
      borderColor: palette.border,
      backgroundColor: palette.surface,
      fontSize: 14,
      color: palette.fg,
    },
  });
