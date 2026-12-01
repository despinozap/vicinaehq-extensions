import { LaunchProps, showHUD } from "@vicinae/api";
import { ApiError, createTask } from "./api";
import { dueLabel, priorityInfo } from "./format";
import { parseQuickAdd } from "./parse";

export default async function AddTodo(
  props: LaunchProps<{ arguments: Arguments.AddTodo }>,
) {
  const text = props.arguments.task.trim();
  if (!text) {
    await showHUD("Task is empty");
    return;
  }
  // Same shortcuts as the list: "Call Ana !urgent @tomorrow 15:00".
  const { title, priority, dueAt } = parseQuickAdd(text);
  try {
    await createTask({
      title,
      priority,
      dueAt: dueAt ? dueAt.toISOString() : null,
    });
    const extras = [
      priorityInfo(priority)?.title,
      dueAt ? dueLabel(dueAt.toISOString()) : undefined,
    ].filter(Boolean);
    await showHUD(
      `Added: ${title}${extras.length ? ` (${extras.join(", ")})` : ""}`,
    );
  } catch (error) {
    if (error instanceof ApiError && error.kind === "expired") {
      await showHUD(
        "API key expired: generate a new one and update the preferences",
      );
      return;
    }
    if (error instanceof ApiError && error.kind === "unauthorized") {
      await showHUD(
        "API key not accepted: check it in the extension preferences",
      );
      return;
    }
    await showHUD(
      `Could not add task: ${error instanceof Error ? error.message : String(error)}`,
    );
  }
}
