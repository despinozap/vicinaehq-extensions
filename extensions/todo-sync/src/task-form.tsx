import {
  Action,
  ActionPanel,
  Form,
  Icon,
  showToast,
  Toast,
  useNavigation,
} from "@vicinae/api";
import { useState } from "react";
import type { Task, TaskInput, TaskPriority } from "./api";
import { PRIORITIES, REMINDERS } from "./format";

const NONE = "none";

type Props = {
  task?: Task;
  initialTitle?: string;
  initialPriority?: TaskPriority;
  initialDueAt?: Date;
  onSubmit: (input: TaskInput) => Promise<void>;
};

export function TaskForm({
  task,
  initialTitle,
  initialPriority,
  initialDueAt,
  onSubmit,
}: Props) {
  const { pop } = useNavigation();
  const [titleError, setTitleError] = useState<string | undefined>();
  const [isSaving, setIsSaving] = useState(false);

  async function submit(values: Form.Values) {
    const title = String(values["title"] ?? "").trim();
    if (!title) {
      setTitleError("Title can't be empty");
      return false;
    }
    const due = values["dueAt"] as Date | null | undefined;
    const priority = String(values["priority"] ?? NONE);
    const reminder = String(values["reminderMinutes"] ?? NONE);

    setIsSaving(true);
    try {
      await onSubmit({
        title,
        content: String(values["content"] ?? "").trim(),
        dueAt: due ? due.toISOString() : null,
        priority: priority === NONE ? null : (priority as TaskPriority),
        reminderMinutes: reminder === NONE ? null : Number(reminder),
      });
      pop();
      return true;
    } catch (error) {
      await showToast({
        style: Toast.Style.Failure,
        title: "Could not save task",
        message: String(error),
      });
      return false;
    } finally {
      setIsSaving(false);
    }
  }

  return (
    <Form
      isLoading={isSaving}
      navigationTitle={task ? "Edit Task" : "New Task"}
      actions={
        <ActionPanel>
          <Action.SubmitForm
            title={task ? "Save" : "Create Task"}
            icon={Icon.Check}
            onSubmit={submit}
          />
        </ActionPanel>
      }
    >
      <Form.TextField
        id="title"
        title="Title"
        placeholder="What needs to be done?"
        defaultValue={task?.title ?? initialTitle ?? ""}
        {...(titleError ? { error: titleError } : {})}
        onChange={() => setTitleError(undefined)}
      />
      <Form.TextArea
        id="content"
        title="Notes"
        placeholder="Markdown supported"
        defaultValue={task?.content ?? ""}
      />
      <Form.Separator />
      <Form.DatePicker
        id="dueAt"
        title="Due"
        type={Form.DatePicker.Type.DateTime}
        defaultValue={
          task?.dueAt ? new Date(task.dueAt) : (initialDueAt ?? null)
        }
      />
      <Form.Dropdown
        id="priority"
        title="Priority"
        defaultValue={task?.priority ?? initialPriority ?? NONE}
      >
        <Form.Dropdown.Item value={NONE} title="None" icon={Icon.Circle} />
        {PRIORITIES.map((p) => (
          <Form.Dropdown.Item
            key={p.value}
            value={p.value}
            title={p.title}
            icon={{ source: p.icon, tintColor: p.color }}
          />
        ))}
      </Form.Dropdown>
      <Form.Dropdown
        id="reminderMinutes"
        title="Reminder"
        defaultValue={
          task?.reminderMinutes === null || task?.reminderMinutes === undefined
            ? NONE
            : String(task.reminderMinutes)
        }
      >
        <Form.Dropdown.Item value={NONE} title="Default" icon={Icon.Bell} />
        {/* Keep a value set elsewhere that is not one of the presets. */}
        {task?.reminderMinutes != null &&
          !REMINDERS.some((r) => r.value === task.reminderMinutes) && (
            <Form.Dropdown.Item
              value={String(task.reminderMinutes)}
              title={`${task.reminderMinutes} minutes before`}
            />
          )}
        {REMINDERS.map((r) => (
          <Form.Dropdown.Item
            key={r.value}
            value={String(r.value)}
            title={r.title}
          />
        ))}
      </Form.Dropdown>
    </Form>
  );
}
