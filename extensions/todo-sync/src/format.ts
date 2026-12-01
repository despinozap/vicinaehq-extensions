import { Color, Icon } from "@vicinae/api";
import type { Task, TaskPriority } from "./api";

export type Bucket = "overdue" | "today" | "upcoming" | "someday" | "done";

export const BUCKETS: { key: Bucket; title: string }[] = [
  { key: "overdue", title: "Overdue" },
  { key: "today", title: "Today" },
  { key: "upcoming", title: "Upcoming" },
  { key: "someday", title: "No Due Date" },
  { key: "done", title: "Done" },
];

export function startOfDay(date: Date): Date {
  return new Date(date.getFullYear(), date.getMonth(), date.getDate());
}

export function addDays(date: Date, days: number): Date {
  const next = new Date(date);
  next.setDate(next.getDate() + days);
  return next;
}

export function bucketOf(task: Task, now = new Date()): Bucket {
  if (task.status === "done") return "done";
  if (!task.dueAt) return "someday";
  const due = new Date(task.dueAt);
  if (due < now) return "overdue";
  if (due < addDays(startOfDay(now), 1)) return "today";
  return "upcoming";
}

const time = (date: Date) =>
  date.toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" });

/** Short, human due label: "Today 15:00", "Tomorrow 09:00", "Fri 10:00", "12 Dec". */
export function dueLabel(iso: string, now = new Date()): string {
  const due = new Date(iso);
  const days = Math.round(
    (startOfDay(due).getTime() - startOfDay(now).getTime()) / 86_400_000,
  );
  if (days === 0) return `Today ${time(due)}`;
  if (days === 1) return `Tomorrow ${time(due)}`;
  if (days === -1) return `Yesterday ${time(due)}`;
  if (days > 1 && days < 7)
    return `${due.toLocaleDateString([], { weekday: "short" })} ${time(due)}`;
  if (days < 0 && days > -7) return `${-days} days ago`;
  const sameYear = due.getFullYear() === now.getFullYear();
  return due.toLocaleDateString([], {
    day: "numeric",
    month: "short",
    ...(sameYear ? {} : { year: "numeric" }),
  });
}

export function fullDate(iso: string): string {
  return new Date(iso).toLocaleString([], {
    weekday: "short",
    day: "numeric",
    month: "short",
    year: "numeric",
    hour: "2-digit",
    minute: "2-digit",
  });
}

export const PRIORITIES: {
  value: TaskPriority;
  title: string;
  color: Color;
  icon: Icon;
}[] = [
  {
    value: "urgent",
    title: "Urgent",
    color: Color.Red,
    icon: Icon.Exclamationmark3,
  },
  {
    value: "high",
    title: "High",
    color: Color.Orange,
    icon: Icon.Exclamationmark2,
  },
  {
    value: "normal",
    title: "Normal",
    color: Color.Blue,
    icon: Icon.Exclamationmark,
  },
  { value: "low", title: "Low", color: Color.SecondaryText, icon: Icon.Minus },
];

export function priorityInfo(priority: TaskPriority | null) {
  return PRIORITIES.find((p) => p.value === priority);
}

/** Lower sorts first: urgent, high, normal, no priority, low. */
export function priorityRank(priority: TaskPriority | null): number {
  switch (priority) {
    case "urgent":
      return 0;
    case "high":
      return 1;
    case "normal":
      return 2;
    case "low":
      return 4;
    default:
      return 3;
  }
}

/**
 * Order inside a section. Dated sections: earliest due first, then priority.
 * No Due Date: priority, then the manual order. Done: most recently completed first.
 * Array.prototype.sort is stable, so ties keep the server (manual) order.
 */
export function sortSection(bucket: Bucket, tasks: Task[]): Task[] {
  const sorted = [...tasks];
  if (bucket === "done") {
    return sorted.sort((a, b) =>
      (b.doneAt ?? "").localeCompare(a.doneAt ?? ""),
    );
  }
  if (bucket === "someday") {
    return sorted.sort(
      (a, b) => priorityRank(a.priority) - priorityRank(b.priority),
    );
  }
  return sorted.sort(
    (a, b) =>
      new Date(a.dueAt!).getTime() - new Date(b.dueAt!).getTime() ||
      priorityRank(a.priority) - priorityRank(b.priority),
  );
}

export const REMINDERS: { value: number; title: string }[] = [
  { value: 0, title: "At due time" },
  { value: 5, title: "5 minutes before" },
  { value: 15, title: "15 minutes before" },
  { value: 30, title: "30 minutes before" },
  { value: 60, title: "1 hour before" },
  { value: 120, title: "2 hours before" },
  { value: 1440, title: "1 day before" },
];

export function reminderLabel(minutes: number | null): string {
  if (minutes === null) return "Default";
  return (
    REMINDERS.find((r) => r.value === minutes)?.title ??
    `${minutes} minutes before`
  );
}

export function atHour(base: Date, hours: number, minutes = 0): Date {
  const d = new Date(base);
  d.setHours(hours, minutes, 0, 0);
  return d;
}

/** Quick due presets used by the "Set Due Date" submenu. */
export function duePresets(now = new Date()): { title: string; date: Date }[] {
  const today = startOfDay(now);
  const presets: { title: string; date: Date }[] = [];

  // Relative presets are rounded to the minute.
  const inMinutes = (minutes: number) => {
    const d = new Date(now.getTime() + minutes * 60_000);
    d.setSeconds(0, 0);
    return d;
  };
  const inOneHour = inMinutes(60);
  const inThreeHours = inMinutes(180);
  presets.push({ title: `In 1 Hour (${time(inOneHour)})`, date: inOneHour });
  presets.push({
    title: `In 3 Hours (${time(inThreeHours)})`,
    date: inThreeHours,
  });

  if (now.getHours() < 18) {
    presets.push({ title: "This Evening (18:00)", date: atHour(today, 18) });
  }
  presets.push({
    title: "Tomorrow Morning (09:00)",
    date: atHour(addDays(today, 1), 9),
  });

  // Friday only while it is still ahead this week (Mon–Thu).
  const weekday = today.getDay();
  if (weekday >= 1 && weekday <= 4) {
    presets.push({
      title: "This Friday (09:00)",
      date: atHour(addDays(today, 5 - weekday), 9),
    });
  }
  const daysToMonday = (8 - weekday) % 7 || 7;
  presets.push({
    title: "Next Monday (09:00)",
    date: atHour(addDays(today, daysToMonday), 9),
  });
  return presets;
}
