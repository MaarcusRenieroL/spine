import { toDateString } from "@spine/core";
import { SPINE_VERSION } from "@spine/types";
import { useCallback, useEffect, useMemo, useState } from "react";
import {
  SpineWebStore,
  type WebEntityRecord,
  type WebSyncConfig,
  formatInrFromPaise,
  rupeesToPaise,
} from "./lib/web-store.js";

type NavTab = "today" | "tasks" | "habits" | "finance" | "knowledge" | "focus" | "settings";

const NAV_ITEMS: ReadonlyArray<{ id: NavTab; label: string }> = [
  { id: "today", label: "Today" },
  { id: "tasks", label: "Tasks" },
  { id: "habits", label: "Habits" },
  { id: "finance", label: "Finance" },
  { id: "knowledge", label: "Knowledge" },
  { id: "focus", label: "Focus" },
  { id: "settings", label: "Settings" },
];

const store = new SpineWebStore();

function todayDateIso(): string {
  return toDateString();
}

function formatClock(sec: number): string {
  const s = Math.max(0, Math.floor(sec));
  const m = Math.floor(s / 60);
  const r = s % 60;
  return `${String(m).padStart(2, "0")}:${String(r).padStart(2, "0")}`;
}

export function App() {
  const [tab, setTab] = useState<NavTab>("today");
  const [entities, setEntities] = useState<WebEntityRecord[]>([]);
  const [outboxCount, setOutboxCount] = useState(0);
  const [config, setConfig] = useState<WebSyncConfig>({
    serverUrl: "",
    accessToken: "",
    lastServerSeq: 0,
    theme: "light",
  });
  const [syncMessage, setSyncMessage] = useState<string | null>(null);
  const [syncing, setSyncing] = useState(false);

  // Inputs
  const [captureInput, setCaptureInput] = useState("");
  const [taskTitle, setTaskTitle] = useState("");
  const [taskPriority, setTaskPriority] = useState("P2");
  const [taskFilter, setTaskFilter] = useState<"all" | "open" | "done">("open");
  const [habitTitle, setHabitTitle] = useState("");
  const [txType, setTxType] = useState<"EXPENSE" | "INCOME">("EXPENSE");
  const [txAmount, setTxAmount] = useState("");
  const [txCategory, setTxCategory] = useState("Food");
  const [txNote, setTxNote] = useState("");
  const [noteQuery, setNoteQuery] = useState("");
  const [selectedNoteId, setSelectedNoteId] = useState<string | null>(null);
  const [focusSec, setFocusSec] = useState(1500);
  const [focusRunning, setFocusRunning] = useState(false);

  const reload = useCallback(async () => {
    const [all, pending, cfg] = await Promise.all([
      store.listEntities(),
      store.getOutboxCount(),
      store.getConfig(),
    ]);
    setEntities(all);
    setOutboxCount(pending);
    setConfig(cfg);
    document.documentElement.setAttribute("data-theme", cfg.theme);
  }, []);

  useEffect(() => {
    void reload();
  }, [reload]);

  useEffect(() => {
    if (!focusRunning) return;
    const id = setInterval(() => {
      setFocusSec((prev) => {
        if (prev <= 1) {
          setFocusRunning(false);
          return 0;
        }
        return prev - 1;
      });
    }, 1000);
    return () => clearInterval(id);
  }, [focusRunning]);

  const tasks = useMemo(() => entities.filter((e) => e.entityType === "task"), [entities]);
  const habits = useMemo(() => entities.filter((e) => e.entityType === "habit"), [entities]);
  const checkins = useMemo(
    () => entities.filter((e) => e.entityType === "habit_checkin"),
    [entities],
  );
  const transactions = useMemo(
    () => entities.filter((e) => e.entityType === "transaction"),
    [entities],
  );
  const notes = useMemo(() => entities.filter((e) => e.entityType === "note"), [entities]);

  const todayStr = todayDateIso();
  const completedHabitIds = useMemo(() => {
    const set = new Set<string>();
    for (const c of checkins) {
      if (c.payload.date === todayStr && c.payload.status === "COMPLETED") {
        set.add(String(c.payload.habitId ?? ""));
      }
    }
    return set;
  }, [checkins, todayStr]);

  const openTasks = useMemo(
    () => tasks.filter((t) => String(t.payload.status ?? "OPEN") !== "DONE"),
    [tasks],
  );

  const financeSummary = useMemo(() => {
    let incomePaise = 0;
    let expensePaise = 0;
    for (const tx of transactions) {
      const amt = Number(tx.payload.amountPaise ?? 0);
      if (tx.payload.type === "INCOME") incomePaise += amt;
      else expensePaise += amt;
    }
    return { incomePaise, expensePaise, netPaise: incomePaise - expensePaise };
  }, [transactions]);

  const filteredTasks = useMemo(() => {
    if (taskFilter === "open") return openTasks;
    if (taskFilter === "done") return tasks.filter((t) => t.payload.status === "DONE");
    return tasks;
  }, [tasks, openTasks, taskFilter]);

  const filteredNotes = useMemo(() => {
    const q = noteQuery.trim().toLowerCase();
    if (!q) return notes;
    return notes.filter(
      (n) =>
        String(n.payload.title ?? "")
          .toLowerCase()
          .includes(q) ||
        String(n.payload.bodyMd ?? "")
          .toLowerCase()
          .includes(q),
    );
  }, [notes, noteQuery]);

  const activeNote = useMemo(
    () => notes.find((n) => n.id === selectedNoteId) ?? filteredNotes[0] ?? null,
    [notes, filteredNotes, selectedNoteId],
  );

  async function handleQuickCapture() {
    const text = captureInput.trim();
    if (!text) return;
    if (/^(todo|task)[:\s]/i.test(text)) {
      await store.upsertEntity("task", {
        title: text.replace(/^(todo|task)[:\s]+/i, "").trim(),
        priority: "P2",
        status: "OPEN",
      });
    } else {
      await store.upsertEntity("inbox_item", { rawText: text, status: "PENDING" });
    }
    setCaptureInput("");
    await reload();
  }

  async function handleAddTask() {
    const title = taskTitle.trim();
    if (!title) return;
    await store.upsertEntity("task", { title, priority: taskPriority, status: "OPEN" });
    setTaskTitle("");
    await reload();
  }

  async function handleToggleTask(record: WebEntityRecord) {
    const nextStatus = record.payload.status === "DONE" ? "OPEN" : "DONE";
    await store.upsertEntity("task", { ...record.payload, status: nextStatus }, record.id);
    await reload();
  }

  async function handleAddHabit() {
    const title = habitTitle.trim();
    if (!title) return;
    await store.upsertEntity("habit", { title, slot: "ANYTIME" });
    setHabitTitle("");
    await reload();
  }

  async function handleToggleHabit(habitId: string) {
    const existing = checkins.find(
      (c) => c.payload.habitId === habitId && c.payload.date === todayStr,
    );
    const nextStatus = existing?.payload.status === "COMPLETED" ? "MISSED" : "COMPLETED";
    await store.upsertEntity(
      "habit_checkin",
      { habitId, date: todayStr, status: nextStatus },
      existing?.id,
    );
    await reload();
  }

  async function handleAddTransaction() {
    const paise = rupeesToPaise(txAmount);
    if (paise <= 0) return;
    await store.upsertEntity("transaction", {
      type: txType,
      amountPaise: paise,
      category: txCategory.trim() || "General",
      note: txNote.trim(),
      date: todayStr,
    });
    setTxAmount("");
    setTxNote("");
    await reload();
  }

  async function handleNewNote() {
    const created = await store.upsertEntity("note", {
      title: "Untitled Note",
      bodyMd: "",
    });
    setSelectedNoteId(created.id);
    await reload();
  }

  async function handleSyncNow() {
    setSyncing(true);
    setSyncMessage(null);
    const res = await store.syncNow();
    setSyncing(false);
    setSyncMessage(
      res.error
        ? res.error
        : `Synced: pushed ${res.pushed}, pulled ${res.pulled} record${res.pulled === 1 ? "" : "s"}.`,
    );
    await reload();
  }

  async function handleExportJson() {
    const json = await store.exportBackupJson();
    const blob = new Blob([json], { type: "application/json" });
    const url = URL.createObjectURL(blob);
    const link = document.createElement("a");
    link.href = url;
    link.download = `spine-backup-${todayStr}.json`;
    link.click();
    URL.revokeObjectURL(url);
  }

  return (
    <div className="shell">
      <aside className="sidebar">
        <div className="brand">
          <img src="/favicon.svg" alt="Spine" width={28} height={28} />
          <div>
            <div className="brand-title">Spine</div>
            <div className="brand-sub mono">v{SPINE_VERSION} · Local-First</div>
          </div>
        </div>
        <nav className="nav-list" aria-label="Primary navigation">
          {NAV_ITEMS.map((item) => (
            <button
              key={item.id}
              type="button"
              className={`nav-btn ${tab === item.id ? "active" : ""}`}
              onClick={() => setTab(item.id)}
            >
              <span>{item.label}</span>
              {item.id === "tasks" && openTasks.length > 0 ? (
                <span className="mono">{openTasks.length}</span>
              ) : null}
            </button>
          ))}
        </nav>
      </aside>

      <main className="main">
        {tab === "today" ? (
          <>
            <section className="hero">
              <div className="hero-top">
                <div>
                  <div className="hero-kicker mono">{todayStr} · Offline Ready</div>
                  <h1 className="hero-title">Spine Personal OS</h1>
                </div>
                <button
                  type="button"
                  className="btn outline"
                  style={{ color: "inherit", borderColor: "rgba(128,128,128,0.4)" }}
                  onClick={() => void handleSyncNow()}
                >
                  {syncing ? "Syncing..." : `${outboxCount} queued`}
                </button>
              </div>
              <div className="hero-metrics">
                <div>
                  <div className="metric-val mono">{openTasks.length}</div>
                  <div className="metric-lbl">Open Tasks</div>
                </div>
                <div>
                  <div className="metric-val mono">
                    {completedHabitIds.size}/{habits.length}
                  </div>
                  <div className="metric-lbl">Habits Today</div>
                </div>
                <div>
                  <div className="metric-val mono">
                    {formatInrFromPaise(financeSummary.expensePaise)}
                  </div>
                  <div className="metric-lbl">Spent</div>
                </div>
              </div>
            </section>

            <section className="card">
              <div className="row-between">
                <strong>Quick Capture</strong>
                <span className="list-sub">Prefix `task:` to create a task directly</span>
              </div>
              <div className="row">
                <input
                  className="input"
                  value={captureInput}
                  onChange={(e) => setCaptureInput(e.target.value)}
                  onKeyDown={(e) => {
                    if (e.key === "Enter") void handleQuickCapture();
                  }}
                  placeholder="Capture a thought, note, or task: ..."
                />
                <button type="button" className="btn" onClick={() => void handleQuickCapture()}>
                  Capture
                </button>
              </div>
            </section>

            <div className="section-label">Open Tasks</div>
            <div className="list-group">
              {openTasks.length === 0 ? (
                <div className="list-row">
                  <span className="list-sub">All clear. Add tasks in the Tasks tab.</span>
                </div>
              ) : (
                openTasks.slice(0, 6).map((t) => (
                  <div key={t.id} className="list-row">
                    <div>
                      <div className="list-title">{String(t.payload.title ?? "")}</div>
                      <div className="list-sub mono">{String(t.payload.priority ?? "P2")}</div>
                    </div>
                    <button
                      type="button"
                      className="btn outline"
                      onClick={() => void handleToggleTask(t)}
                    >
                      Done
                    </button>
                  </div>
                ))
              )}
            </div>

            <div className="section-label">Today&apos;s Habits</div>
            <div className="list-group">
              {habits.length === 0 ? (
                <div className="list-row">
                  <span className="list-sub">No habits yet. Create one in the Habits tab.</span>
                </div>
              ) : (
                habits.map((h) => {
                  const done = completedHabitIds.has(h.id);
                  return (
                    <div key={h.id} className="list-row">
                      <div className={`list-title ${done ? "done" : ""}`}>
                        {String(h.payload.title ?? "")}
                      </div>
                      <button
                        type="button"
                        className={`btn ${done ? "" : "outline"}`}
                        onClick={() => void handleToggleHabit(h.id)}
                      >
                        {done ? "Completed" : "Check In"}
                      </button>
                    </div>
                  );
                })
              )}
            </div>
          </>
        ) : null}

        {tab === "tasks" ? (
          <>
            <div className="row-between">
              <h1 className="hero-title" style={{ margin: 0 }}>
                Tasks
              </h1>
              <div className="pill-group">
                {(["open", "done", "all"] as const).map((f) => (
                  <button
                    key={f}
                    type="button"
                    className={`pill ${taskFilter === f ? "active" : ""}`}
                    onClick={() => setTaskFilter(f)}
                  >
                    {f.toUpperCase()}
                  </button>
                ))}
              </div>
            </div>
            <section className="card">
              <div className="row">
                <input
                  className="input"
                  value={taskTitle}
                  onChange={(e) => setTaskTitle(e.target.value)}
                  onKeyDown={(e) => {
                    if (e.key === "Enter") void handleAddTask();
                  }}
                  placeholder="New task title..."
                />
                <select
                  className="select"
                  style={{ width: 92 }}
                  value={taskPriority}
                  onChange={(e) => setTaskPriority(e.target.value)}
                >
                  <option value="P1">P1</option>
                  <option value="P2">P2</option>
                  <option value="P3">P3</option>
                  <option value="P4">P4</option>
                </select>
                <button type="button" className="btn" onClick={() => void handleAddTask()}>
                  Add
                </button>
              </div>
            </section>
            <div className="list-group">
              {filteredTasks.length === 0 ? (
                <div className="list-row">
                  <span className="list-sub">No tasks in this view.</span>
                </div>
              ) : (
                filteredTasks.map((t) => {
                  const done = t.payload.status === "DONE";
                  return (
                    <div key={t.id} className="list-row">
                      <div>
                        <div className={`list-title ${done ? "done" : ""}`}>
                          {String(t.payload.title ?? "")}
                        </div>
                        <div className="list-sub mono">{String(t.payload.priority ?? "P2")}</div>
                      </div>
                      <div className="row">
                        <button
                          type="button"
                          className="btn outline"
                          onClick={() => void handleToggleTask(t)}
                        >
                          {done ? "Reopen" : "Complete"}
                        </button>
                        <button
                          type="button"
                          className="btn danger"
                          onClick={() => void store.deleteEntity(t.id).then(reload)}
                        >
                          Delete
                        </button>
                      </div>
                    </div>
                  );
                })
              )}
            </div>
          </>
        ) : null}

        {tab === "habits" ? (
          <>
            <h1 className="hero-title" style={{ margin: 0 }}>
              Habits
            </h1>
            <section className="card">
              <div className="row">
                <input
                  className="input"
                  value={habitTitle}
                  onChange={(e) => setHabitTitle(e.target.value)}
                  onKeyDown={(e) => {
                    if (e.key === "Enter") void handleAddHabit();
                  }}
                  placeholder="New daily habit (e.g. Read 20 pages)..."
                />
                <button type="button" className="btn" onClick={() => void handleAddHabit()}>
                  Add
                </button>
              </div>
            </section>
            <div className="list-group">
              {habits.length === 0 ? (
                <div className="list-row">
                  <span className="list-sub">No habits configured yet.</span>
                </div>
              ) : (
                habits.map((h) => {
                  const done = completedHabitIds.has(h.id);
                  return (
                    <div key={h.id} className="list-row">
                      <div className={`list-title ${done ? "done" : ""}`}>
                        {String(h.payload.title ?? "")}
                      </div>
                      <div className="row">
                        <button
                          type="button"
                          className={`btn ${done ? "" : "outline"}`}
                          onClick={() => void handleToggleHabit(h.id)}
                        >
                          {done ? "Done Today" : "Check In"}
                        </button>
                        <button
                          type="button"
                          className="btn danger"
                          onClick={() => void store.deleteEntity(h.id).then(reload)}
                        >
                          Delete
                        </button>
                      </div>
                    </div>
                  );
                })
              )}
            </div>
          </>
        ) : null}

        {tab === "finance" ? (
          <>
            <h1 className="hero-title" style={{ margin: 0 }}>
              Finance (INR)
            </h1>
            <section className="hero">
              <div className="hero-kicker mono">Integer-Paise Ledger</div>
              <div className="hero-metrics" style={{ borderTop: "none", paddingTop: 0 }}>
                <div>
                  <div className="metric-val mono">
                    {formatInrFromPaise(financeSummary.incomePaise)}
                  </div>
                  <div className="metric-lbl">Income</div>
                </div>
                <div>
                  <div className="metric-val mono">
                    {formatInrFromPaise(financeSummary.expensePaise)}
                  </div>
                  <div className="metric-lbl">Expense</div>
                </div>
                <div>
                  <div className="metric-val mono">
                    {formatInrFromPaise(financeSummary.netPaise)}
                  </div>
                  <div className="metric-lbl">Net</div>
                </div>
              </div>
            </section>
            <section className="card">
              <div className="pill-group">
                {(["EXPENSE", "INCOME"] as const).map((t) => (
                  <button
                    key={t}
                    type="button"
                    className={`pill ${txType === t ? "active" : ""}`}
                    onClick={() => setTxType(t)}
                  >
                    {t}
                  </button>
                ))}
              </div>
              <div className="row">
                <input
                  className="input mono"
                  value={txAmount}
                  onChange={(e) => setTxAmount(e.target.value)}
                  placeholder="Amount (₹)"
                />
                <input
                  className="input"
                  value={txCategory}
                  onChange={(e) => setTxCategory(e.target.value)}
                  placeholder="Category"
                />
                <input
                  className="input"
                  value={txNote}
                  onChange={(e) => setTxNote(e.target.value)}
                  placeholder="Note"
                />
                <button type="button" className="btn" onClick={() => void handleAddTransaction()}>
                  Save
                </button>
              </div>
            </section>
            <div className="list-group">
              {transactions.length === 0 ? (
                <div className="list-row">
                  <span className="list-sub">No transactions recorded yet.</span>
                </div>
              ) : (
                transactions.map((tx) => {
                  const paise = Number(tx.payload.amountPaise ?? 0);
                  const isIncome = tx.payload.type === "INCOME";
                  return (
                    <div key={tx.id} className="list-row">
                      <div>
                        <div className="list-title">{String(tx.payload.category ?? "General")}</div>
                        <div className="list-sub">
                          {String(tx.payload.date ?? "")}
                          {tx.payload.note ? ` · ${String(tx.payload.note)}` : ""}
                        </div>
                      </div>
                      <div className="row">
                        <span className="mono" style={{ fontWeight: 700 }}>
                          {isIncome ? "+" : "-"}
                          {formatInrFromPaise(paise)}
                        </span>
                        <button
                          type="button"
                          className="btn danger"
                          onClick={() => void store.deleteEntity(tx.id).then(reload)}
                        >
                          Delete
                        </button>
                      </div>
                    </div>
                  );
                })
              )}
            </div>
          </>
        ) : null}

        {tab === "knowledge" ? (
          <>
            <div className="row-between">
              <h1 className="hero-title" style={{ margin: 0 }}>
                Knowledge Base
              </h1>
              <button type="button" className="btn" onClick={() => void handleNewNote()}>
                + New Note
              </button>
            </div>
            <div className="split-pane">
              <div className="card">
                <input
                  className="input"
                  value={noteQuery}
                  onChange={(e) => setNoteQuery(e.target.value)}
                  placeholder="Search notes..."
                />
                <div className="nav-list">
                  {filteredNotes.length === 0 ? (
                    <span className="list-sub">No notes found.</span>
                  ) : (
                    filteredNotes.map((n) => (
                      <button
                        key={n.id}
                        type="button"
                        className={`nav-btn ${activeNote?.id === n.id ? "active" : ""}`}
                        onClick={() => setSelectedNoteId(n.id)}
                      >
                        <span>{String(n.payload.title ?? "Untitled")}</span>
                      </button>
                    ))
                  )}
                </div>
              </div>
              <div className="card">
                {activeNote ? (
                  <>
                    <div className="row">
                      <input
                        className="input"
                        value={String(activeNote.payload.title ?? "")}
                        onChange={(e) =>
                          void store
                            .upsertEntity(
                              "note",
                              { ...activeNote.payload, title: e.target.value },
                              activeNote.id,
                            )
                            .then(reload)
                        }
                        placeholder="Note title..."
                      />
                      <button
                        type="button"
                        className="btn danger"
                        onClick={() => void store.deleteEntity(activeNote.id).then(reload)}
                      >
                        Delete
                      </button>
                    </div>
                    <textarea
                      className="textarea"
                      value={String(activeNote.payload.bodyMd ?? "")}
                      onChange={(e) =>
                        void store
                          .upsertEntity(
                            "note",
                            { ...activeNote.payload, bodyMd: e.target.value },
                            activeNote.id,
                          )
                          .then(reload)
                      }
                      placeholder="Write Markdown notes locally..."
                    />
                  </>
                ) : (
                  <span className="list-sub">Select or create a note to start writing.</span>
                )}
              </div>
            </div>
          </>
        ) : null}

        {tab === "focus" ? (
          <>
            <h1 className="hero-title" style={{ margin: 0 }}>
              Deep Focus
            </h1>
            <section className="card">
              <div className="focus-clock mono">{formatClock(focusSec)}</div>
              <div className="row" style={{ justifyContent: "center" }}>
                <button
                  type="button"
                  className="btn"
                  onClick={() => setFocusRunning((prev) => !prev)}
                >
                  {focusRunning ? "Pause" : "Start"}
                </button>
                <button
                  type="button"
                  className="btn outline"
                  onClick={() => {
                    setFocusRunning(false);
                    setFocusSec(1500);
                  }}
                >
                  25m Reset
                </button>
                <button
                  type="button"
                  className="btn outline"
                  onClick={() => {
                    setFocusRunning(false);
                    setFocusSec(3000);
                  }}
                >
                  50m Reset
                </button>
              </div>
            </section>
          </>
        ) : null}

        {tab === "settings" ? (
          <>
            <h1 className="hero-title" style={{ margin: 0 }}>
              Settings
            </h1>
            <section className="card">
              <strong>Sync Server Connection</strong>
              <input
                className="input"
                value={config.serverUrl}
                onChange={(e) => setConfig((prev) => ({ ...prev, serverUrl: e.target.value }))}
                placeholder="https://spine.example.com or http://100.x.y.z:3000"
              />
              <input
                className="input"
                type="password"
                value={config.accessToken}
                onChange={(e) => setConfig((prev) => ({ ...prev, accessToken: e.target.value }))}
                placeholder="Access token"
              />
              <div className="row">
                <button
                  type="button"
                  className="btn"
                  onClick={() =>
                    void store
                      .saveConfig({
                        serverUrl: config.serverUrl,
                        accessToken: config.accessToken,
                      })
                      .then(reload)
                  }
                >
                  Save Connection
                </button>
                <button
                  type="button"
                  className="btn outline"
                  disabled={syncing}
                  onClick={() => void handleSyncNow()}
                >
                  {syncing ? "Syncing..." : `Sync Now (${outboxCount} queued)`}
                </button>
              </div>
              {syncMessage ? <span className="list-sub">{syncMessage}</span> : null}
            </section>

            <section className="card">
              <div className="row-between">
                <div>
                  <strong>Appearance</strong>
                  <div className="list-sub">Editorial Monochrome theme</div>
                </div>
                <button
                  type="button"
                  className="btn outline"
                  onClick={() =>
                    void store
                      .saveConfig({ theme: config.theme === "light" ? "dark" : "light" })
                      .then(reload)
                  }
                >
                  Switch to {config.theme === "light" ? "Dark" : "Light"}
                </button>
              </div>
            </section>

            <section className="card">
              <div className="row-between">
                <div>
                  <strong>Offline Backup</strong>
                  <div className="list-sub">Export all local entities as JSON</div>
                </div>
                <button
                  type="button"
                  className="btn outline"
                  onClick={() => void handleExportJson()}
                >
                  Export JSON
                </button>
              </div>
            </section>
          </>
        ) : null}
      </main>

      <nav className="bottom-dock" aria-label="Mobile navigation">
        {NAV_ITEMS.map((item) => (
          <button
            key={item.id}
            type="button"
            className={`nav-btn ${tab === item.id ? "active" : ""}`}
            onClick={() => setTab(item.id)}
          >
            {item.label}
          </button>
        ))}
      </nav>
    </div>
  );
}
