import {
  Action,
  ActionPanel,
  Alert,
  Cache,
  Color,
  confirmAlert,
  Icon,
  List,
  LocalStorage,
  openExtensionPreferences,
  showToast,
  Toast,
} from "@vicinae/api";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  ApiError,
  createTask,
  deleteDoneTasks,
  deleteTask,
  isAuthError,
  listTasks,
  projectKey,
  reorderTasks,
  Task,
  TaskInput,
  TaskPatch,
  updateTask,
} from "./api";
import {
  addDays,
  BUCKETS,
  bucketOf,
  dueLabel,
  duePresets,
  fullDate,
  PRIORITIES,
  priorityInfo,
  reminderLabel,
  sortSection,
} from "./format";
import { parseQuickAdd } from "./parse";
import { TaskForm } from "./task-form";

const cache = new Cache();
const SHOW_DONE_KEY = "showDone";

function errorMessage(error: unknown): string {
  return error instanceof Error ? error.message : String(error);
}

function readCachedTasks(key: string): Task[] | undefined {
  try {
    const raw = cache.get(key);
    const parsed: unknown = raw ? JSON.parse(raw) : undefined;
    return Array.isArray(parsed) ? (parsed as Task[]) : undefined;
  } catch {
    return undefined;
  }
}

/**
 * Puts back the previous version of the given tasks (re-inserting deleted ones at
 * their old position) and leaves every other task as it is now.
 */
function restore(current: Task[], previous: Task[], ids: number[]): Task[] {
  const touched = new Set(ids);
  const before = new Map(
    previous.filter((t) => touched.has(t.id)).map((t) => [t.id, t]),
  );
  const result = current.map((t) => before.get(t.id) ?? t);
  previous.forEach((t, index) => {
    if (touched.has(t.id) && !result.some((r) => r.id === t.id)) {
      result.splice(Math.min(index, result.length), 0, t);
    }
  });
  return result;
}

export default function TodoListCommand() {
  const key = useMemo(() => `tasks:${projectKey()}`, []);
  const cached = useMemo(() => readCachedTasks(key), [key]);

  // Show the last saved list right away; the server answer replaces it.
  const [tasks, setTasks] = useState<Task[]>(cached ?? []);
  const [isLoading, setIsLoading] = useState(true);
  const [loadError, setLoadError] = useState<string | undefined>();
  // An expired or rejected key replaces the list with a screen that explains the fix.
  const [authError, setAuthError] = useState<ApiError | undefined>();
  const [isOffline, setIsOffline] = useState(false);
  const [searchText, setSearchText] = useState("");
  const [showDetail, setShowDetail] = useState(false);
  const [showDone, setShowDone] = useState(true);
  // Latest list for async callbacks (e.g. after a confirmation alert).
  const tasksRef = useRef(tasks);
  tasksRef.current = tasks;
  // Only cache what came from (or was confirmed by) the server.
  const syncedRef = useRef(false);

  useEffect(() => {
    LocalStorage.getItem<boolean>(SHOW_DONE_KEY)
      .then((value) => {
        if (typeof value === "boolean") setShowDone(value);
      })
      .catch(() => undefined);
  }, []);

  useEffect(() => {
    if (syncedRef.current) cache.set(key, JSON.stringify(tasks));
  }, [key, tasks]);

  const reload = useCallback(async () => {
    setIsLoading(true);
    try {
      const fresh = await listTasks();
      syncedRef.current = true;
      setTasks(fresh);
      setLoadError(undefined);
      setAuthError(undefined);
      setIsOffline(false);
    } catch (error) {
      if (isAuthError(error)) {
        setAuthError(error);
      } else if (tasksRef.current.length > 0 || cached?.length) {
        // Keep showing what we have.
        setIsOffline(true);
        await showToast({
          style: Toast.Style.Failure,
          title: "Offline: showing saved tasks",
          message: errorMessage(error),
        });
      } else {
        setLoadError(errorMessage(error));
      }
    } finally {
      setIsLoading(false);
    }
  }, [cached]);

  useEffect(() => {
    void reload();
  }, [reload]);

  /** Applies a change locally first, then on the server; on failure restores the previous list. */
  async function mutate(
    optimistic: (current: Task[]) => Task[],
    remote: () => Promise<void>,
    failure: string,
    ids?: number[],
  ) {
    const previous = tasksRef.current;
    setTasks((current) => optimistic(current));
    try {
      await remote();
    } catch (error) {
      // Undo only the tasks this change touched, so other changes made meanwhile survive.
      setTasks((current) => (ids ? restore(current, previous, ids) : previous));
      if (isAuthError(error)) {
        setAuthError(error);
        return;
      }
      await showToast({
        style: Toast.Style.Failure,
        title: failure,
        message: errorMessage(error),
      });
    }
  }

  const replaceTask = (saved: Task) =>
    setTasks((current) => current.map((t) => (t.id === saved.id ? saved : t)));

  async function patch(
    task: Task,
    changes: TaskPatch,
    failure = "Could not update task",
  ) {
    await mutate(
      (current) =>
        current.map((t) => (t.id === task.id ? { ...t, ...changes } : t)),
      async () => replaceTask(await updateTask(task.id, changes)),
      failure,
      [task.id],
    );
  }

  async function add(input: TaskInput) {
    const toast = await showToast({
      style: Toast.Style.Animated,
      title: "Adding task…",
    });
    try {
      const created = await createTask(input);
      // The server puts new tasks first.
      setTasks((current) => [created, ...current]);
      toast.style = Toast.Style.Success;
      toast.title = "Task added";
    } catch (error) {
      toast.style = Toast.Style.Failure;
      toast.title = "Could not add task";
      toast.message = errorMessage(error);
      if (isAuthError(error)) setAuthError(error);
      throw error;
    }
  }

  async function quickAdd() {
    const text = searchText.trim();
    if (!text) return;
    const { title, priority, dueAt } = parseQuickAdd(text);
    setSearchText("");
    try {
      await add({ title, priority, dueAt: dueAt ? dueAt.toISOString() : null });
    } catch {
      setSearchText(text); // Give the text back so it isn't lost.
    }
  }

  function toggle(task: Task) {
    const done = task.status !== "done";
    void mutate(
      (current) =>
        current.map((t) =>
          t.id === task.id
            ? {
                ...t,
                status: done ? "done" : "undone",
                doneAt: done ? new Date().toISOString() : null,
              }
            : t,
        ),
      async () =>
        replaceTask(
          await updateTask(task.id, { status: done ? "done" : "undone" }),
        ),
      done ? "Could not complete task" : "Could not reopen task",
      [task.id],
    );
  }

  function toggleShowDone() {
    const next = !showDone;
    setShowDone(next);
    LocalStorage.setItem(SHOW_DONE_KEY, next).catch(() => undefined);
  }

  async function remove(task: Task) {
    const confirmed = await confirmAlert({
      title: "Delete task?",
      message: `"${task.title}" will be permanently deleted.`,
      primaryAction: { title: "Delete", style: Alert.ActionStyle.Destructive },
    });
    if (!confirmed) return;
    await mutate(
      (current) => current.filter((t) => t.id !== task.id),
      () => deleteTask(task.id),
      "Could not delete task",
      [task.id],
    );
  }

  async function clearDone() {
    const doneIds = tasksRef.current
      .filter((t) => t.status === "done")
      .map((t) => t.id);
    const count = doneIds.length;
    const confirmed = await confirmAlert({
      title: `Delete ${count} completed task${count === 1 ? "" : "s"}?`,
      message: "They will be permanently deleted.",
      primaryAction: { title: "Delete", style: Alert.ActionStyle.Destructive },
    });
    if (!confirmed) return;
    await mutate(
      (current) => current.filter((t) => t.status !== "done"),
      deleteDoneTasks,
      "Could not clear tasks",
      doneIds,
    );
  }

  /**
   * Moves a task without a due date past its neighbour of the same priority (the
   * only tasks whose order is manual). Reloads first so the server accepts the
   * new order even if tasks were added elsewhere in the meantime.
   */
  async function move(task: Task, direction: -1 | 1) {
    let fresh: Task[];
    try {
      fresh = await listTasks();
    } catch (error) {
      if (isAuthError(error)) {
        setAuthError(error);
        return;
      }
      await showToast({
        style: Toast.Style.Failure,
        title: "Could not reorder tasks",
        message: errorMessage(error),
      });
      return;
    }
    syncedRef.current = true;
    const current = fresh.find((t) => t.id === task.id);
    if (!current || bucketOf(current) !== "someday") {
      setTasks(fresh);
      return;
    }
    const peers = fresh.filter(
      (t) => bucketOf(t) === "someday" && t.priority === current.priority,
    );
    const target = peers[peers.findIndex((t) => t.id === task.id) + direction];
    if (!target) {
      setTasks(fresh);
      return;
    }
    const next = [...fresh];
    const a = next.findIndex((t) => t.id === task.id);
    const b = next.findIndex((t) => t.id === target.id);
    [next[a], next[b]] = [target, current];
    setTasks(fresh);
    // mutate() reads the ref; point it at the fresh list so a failure rolls back to it.
    tasksRef.current = fresh;
    await mutate(
      () => next,
      () => reorderTasks(next.map((t) => t.id)),
      "Could not reorder tasks",
    );
  }

  const query = searchText.trim();
  const lowerQuery = query.toLowerCase();
  const parsed = useMemo(
    () => (query ? parseQuickAdd(query) : undefined),
    [query],
  );
  const hasShortcuts =
    !!parsed && (parsed.priority !== null || parsed.dueAt !== null);

  const sections = useMemo(() => {
    const now = new Date();
    // With shortcuts typed, filter by the plain title part only.
    const needle = (hasShortcuts ? parsed!.title : query).toLowerCase();
    const visible = needle
      ? tasks.filter(
          (t) =>
            t.title.toLowerCase().includes(needle) ||
            t.content.toLowerCase().includes(needle),
        )
      : tasks;
    return BUCKETS.filter((b) => showDone || b.key !== "done").map((b) => ({
      ...b,
      tasks: sortSection(
        b.key,
        visible.filter((t) => bucketOf(t, now) === b.key),
      ),
    }));
  }, [tasks, query, parsed, hasShortcuts, showDone]);

  const doneCount = tasks.filter((t) => t.status === "done").length;
  const pendingCount = tasks.length - doneCount;
  const hasExactMatch =
    !hasShortcuts && tasks.some((t) => t.title.toLowerCase() === lowerQuery);

  const globalActions = (
    <>
      <ActionPanel.Section>
        <Action.Push
          title="New Task…"
          icon={Icon.Plus}
          shortcut={{ modifiers: ["ctrl"], key: "n" }}
          target={
            <TaskForm initialTitle={parsed?.title ?? ""} onSubmit={add} />
          }
        />
        <Action
          title={showDetail ? "Hide Details" : "Show Details"}
          icon={Icon.AppWindowSidebarRight}
          shortcut={{ modifiers: ["ctrl"], key: "d" }}
          onAction={() => setShowDetail((v) => !v)}
        />
        <Action
          title={showDone ? "Hide Completed Tasks" : "Show Completed Tasks"}
          icon={showDone ? Icon.EyeDisabled : Icon.Eye}
          shortcut={{ modifiers: ["ctrl"], key: "h" }}
          onAction={toggleShowDone}
        />
        <Action
          title="Refresh"
          icon={Icon.ArrowClockwise}
          shortcut={{ modifiers: ["ctrl"], key: "r" }}
          onAction={() => void reload()}
        />
      </ActionPanel.Section>
      <ActionPanel.Section>
        {doneCount > 0 && (
          <Action
            title="Delete Completed Tasks"
            icon={Icon.Eraser}
            style={Action.Style.Destructive}
            shortcut={{ modifiers: ["ctrl", "shift"], key: "x" }}
            onAction={() => void clearDone()}
          />
        )}
        <Action
          title="Open Extension Preferences"
          icon={Icon.Cog}
          onAction={openExtensionPreferences}
        />
      </ActionPanel.Section>
    </>
  );

  function dueAccessory(iso: string): List.Item.Accessory {
    const overdue = new Date(iso) < new Date();
    return {
      icon: {
        source: Icon.Calendar,
        tintColor: overdue ? Color.Red : Color.SecondaryText,
      },
      text: {
        value: dueLabel(iso),
        color: overdue ? Color.Red : Color.SecondaryText,
      },
      tooltip: `Due ${fullDate(iso)}`,
    };
  }

  function accessories(task: Task): List.Item.Accessory[] {
    const result: List.Item.Accessory[] = [];
    if (task.content) result.push({ icon: Icon.Text, tooltip: "Has notes" });
    const priority = priorityInfo(task.priority);
    if (priority && task.status !== "done") {
      result.push({
        tag: { value: priority.title, color: priority.color },
        tooltip: "Priority",
      });
    }
    if (task.status === "done") {
      if (task.doneAt)
        result.push({
          text: dueLabel(task.doneAt),
          tooltip: `Completed ${fullDate(task.doneAt)}`,
        });
    } else if (task.dueAt) {
      result.push(dueAccessory(task.dueAt));
    }
    return result;
  }

  function detail(task: Task) {
    const priority = priorityInfo(task.priority);
    return (
      <List.Item.Detail
        markdown={`# ${task.title}\n\n${task.content || "_No notes_"}`}
        metadata={
          <List.Item.Detail.Metadata>
            <List.Item.Detail.Metadata.Label
              title="Status"
              text={task.status === "done" ? "Done" : "Pending"}
              icon={
                task.status === "done"
                  ? { source: Icon.CheckCircle, tintColor: Color.Green }
                  : Icon.Circle
              }
            />
            <List.Item.Detail.Metadata.Label
              title="Priority"
              text={
                priority
                  ? { value: priority.title, color: priority.color }
                  : "None"
              }
            />
            <List.Item.Detail.Metadata.Label
              title="Due"
              text={task.dueAt ? fullDate(task.dueAt) : "No due date"}
            />
            {task.dueAt && (
              <List.Item.Detail.Metadata.Label
                title="Reminder"
                text={reminderLabel(task.reminderMinutes)}
              />
            )}
            <List.Item.Detail.Metadata.Separator />
            <List.Item.Detail.Metadata.Label
              title="Created"
              text={fullDate(task.createdAt)}
            />
            {task.doneAt && (
              <List.Item.Detail.Metadata.Label
                title="Completed"
                text={fullDate(task.doneAt)}
              />
            )}
          </List.Item.Detail.Metadata>
        }
      />
    );
  }

  function renderTask(task: Task) {
    const done = task.status === "done";
    const priority = priorityInfo(task.priority);
    const canMove = !done && !task.dueAt;
    const icon = done
      ? { source: Icon.CheckCircle, tintColor: Color.Green }
      : {
          source: Icon.Circle,
          tintColor:
            priority && !showDetail ? priority.color : Color.SecondaryText,
        };

    return (
      <List.Item
        key={task.id}
        title={task.title}
        icon={icon}
        {...(showDetail
          ? { detail: detail(task) }
          : { accessories: accessories(task) })}
        actions={
          <ActionPanel>
            <ActionPanel.Section>
              <Action
                title={done ? "Mark as Pending" : "Mark as Done"}
                icon={done ? Icon.Circle : Icon.CheckCircle}
                onAction={() => toggle(task)}
              />
              {query && !hasExactMatch && (
                <Action
                  title="Add as New Task"
                  icon={Icon.Plus}
                  onAction={quickAdd}
                />
              )}
              <Action.Push
                title="Edit Task"
                icon={Icon.Pencil}
                shortcut={{ modifiers: ["ctrl"], key: "e" }}
                target={
                  <TaskForm
                    task={task}
                    onSubmit={async (input) => {
                      try {
                        replaceTask(await updateTask(task.id, input));
                      } catch (error) {
                        if (isAuthError(error)) setAuthError(error);
                        throw error;
                      }
                    }}
                  />
                }
              />
              <ActionPanel.Submenu
                title="Set Priority"
                icon={Icon.Flag}
                shortcut={{ modifiers: ["ctrl"], key: "p" }}
              >
                {PRIORITIES.map((p) => (
                  <Action
                    key={p.value}
                    title={p.title}
                    icon={{ source: p.icon, tintColor: p.color }}
                    onAction={() => void patch(task, { priority: p.value })}
                  />
                ))}
                <Action
                  title="None"
                  icon={Icon.Circle}
                  onAction={() => void patch(task, { priority: null })}
                />
              </ActionPanel.Submenu>
              <ActionPanel.Submenu
                title="Set Due Date"
                icon={Icon.Calendar}
                shortcut={{ modifiers: ["ctrl"], key: "t" }}
              >
                {duePresets().map((preset) => (
                  <Action
                    key={preset.title}
                    title={preset.title}
                    icon={Icon.Clock}
                    onAction={() =>
                      void patch(task, { dueAt: preset.date.toISOString() })
                    }
                  />
                ))}
                {task.dueAt && (
                  <Action
                    title="Postpone 1 Day"
                    icon={Icon.ArrowRight}
                    onAction={() =>
                      void patch(task, {
                        // Calendar day, so the time stays the same across DST changes.
                        dueAt: addDays(new Date(task.dueAt!), 1).toISOString(),
                      })
                    }
                  />
                )}
                {task.dueAt && (
                  <Action
                    title="Remove Due Date"
                    icon={Icon.XMarkCircle}
                    onAction={() => void patch(task, { dueAt: null })}
                  />
                )}
              </ActionPanel.Submenu>
              <Action
                title="Delete Task"
                icon={Icon.Trash}
                style={Action.Style.Destructive}
                shortcut={{ modifiers: ["ctrl"], key: "x" }}
                onAction={() => void remove(task)}
              />
            </ActionPanel.Section>
            <ActionPanel.Section>
              {canMove && (
                <Action
                  title="Move Up"
                  icon={Icon.ArrowUp}
                  shortcut={{ modifiers: ["alt"], key: "arrowUp" }}
                  onAction={() => void move(task, -1)}
                />
              )}
              {canMove && (
                <Action
                  title="Move Down"
                  icon={Icon.ArrowDown}
                  shortcut={{ modifiers: ["alt"], key: "arrowDown" }}
                  onAction={() => void move(task, 1)}
                />
              )}
              <Action.CopyToClipboard title="Copy Title" content={task.title} />
            </ActionPanel.Section>
            {globalActions}
          </ActionPanel>
        }
      />
    );
  }

  function newTaskItem() {
    if (!parsed) return null;
    const preview: List.Item.Accessory[] = [];
    const priority = priorityInfo(parsed.priority);
    if (priority)
      preview.push({ tag: { value: priority.title, color: priority.color } });
    if (parsed.dueAt) preview.push(dueAccessory(parsed.dueAt.toISOString()));
    return (
      <List.Section title="New Task">
        <List.Item
          title={`Add "${parsed.title}"`}
          icon={{ source: Icon.Plus, tintColor: Color.Blue }}
          accessories={preview}
          actions={
            <ActionPanel>
              <Action title="Add Task" icon={Icon.Plus} onAction={quickAdd} />
              <Action.Push
                title="Add with Details…"
                icon={Icon.Pencil}
                shortcut={{ modifiers: ["ctrl"], key: "e" }}
                target={
                  <TaskForm
                    initialTitle={parsed.title}
                    {...(parsed.priority
                      ? { initialPriority: parsed.priority }
                      : {})}
                    {...(parsed.dueAt ? { initialDueAt: parsed.dueAt } : {})}
                    onSubmit={add}
                  />
                }
              />
              {globalActions}
            </ActionPanel>
          }
        />
      </List.Section>
    );
  }

  const status = [
    isOffline ? "Offline" : undefined,
    `${pendingCount} pending`,
    showDone ? `${doneCount} done` : `${doneCount} done hidden`,
  ].filter(Boolean);

  return (
    <List
      isLoading={isLoading}
      isShowingDetail={showDetail}
      searchText={searchText}
      onSearchTextChange={setSearchText}
      filtering={false}
      searchBarPlaceholder="Add a task (!urgent @tomorrow 15:00) or filter your tasks"
      navigationTitle={status.join(" · ")}
    >
      {authError ? (
        <List.EmptyView
          icon={{ source: Icon.Key, tintColor: Color.Orange }}
          title={
            authError.kind === "expired"
              ? "API key expired"
              : "API key not accepted"
          }
          description={
            authError.kind === "expired"
              ? "Generate a new key for the project, then paste it in the extension preferences."
              : "The key is invalid, revoked or disabled. Check it in the project, then update the extension preferences."
          }
          actions={
            <ActionPanel>
              <Action
                title="Open Extension Preferences"
                icon={Icon.Cog}
                onAction={openExtensionPreferences}
              />
              <Action
                title="Retry"
                icon={Icon.ArrowClockwise}
                onAction={() => void reload()}
              />
            </ActionPanel>
          }
        />
      ) : loadError ? (
        <List.EmptyView
          icon={{ source: Icon.Warning, tintColor: Color.Red }}
          title="Could not load tasks"
          description={`${loadError}\n\nCheck the project URL and API key in the extension preferences.`}
          actions={
            <ActionPanel>
              <Action
                title="Retry"
                icon={Icon.ArrowClockwise}
                onAction={() => void reload()}
              />
              <Action
                title="Open Extension Preferences"
                icon={Icon.Cog}
                onAction={openExtensionPreferences}
              />
            </ActionPanel>
          }
        />
      ) : (
        <>
          {query && !hasExactMatch && newTaskItem()}

          {!isLoading && tasks.length === 0 && !query && (
            <List.EmptyView
              icon={Icon.CheckCircle}
              title="Nothing to do"
              description="Type a task in the search bar and press Enter to add it."
              actions={<ActionPanel>{globalActions}</ActionPanel>}
            />
          )}

          {sections.map((section) =>
            section.tasks.length ? (
              <List.Section
                key={section.key}
                title={section.title}
                subtitle={String(section.tasks.length)}
              >
                {section.tasks.map(renderTask)}
              </List.Section>
            ) : null,
          )}
        </>
      )}
    </List>
  );
}
