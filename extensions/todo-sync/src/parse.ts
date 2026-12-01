import type { TaskPriority } from "./api";
import { addDays, atHour, startOfDay } from "./format";

export type ParsedTask = {
  title: string;
  priority: TaskPriority | null;
  dueAt: Date | null;
};

const PRIORITY_TOKENS: Record<string, TaskPriority> = {
  "!!!": "urgent",
  "!urgent": "urgent",
  "!u": "urgent",
  "!!": "high",
  "!high": "high",
  "!h": "high",
  "!normal": "normal",
  "!n": "normal",
  "!low": "low",
  "!l": "low",
};

// Sunday = 0, as in Date#getDay. Spanish and English, accents removed.
const WEEKDAYS: Record<string, number> = {
  domingo: 0,
  dom: 0,
  sunday: 0,
  sun: 0,
  lunes: 1,
  lun: 1,
  monday: 1,
  mon: 1,
  martes: 2,
  mar: 2,
  tuesday: 2,
  tue: 2,
  miercoles: 3,
  mie: 3,
  wednesday: 3,
  wed: 3,
  jueves: 4,
  jue: 4,
  thursday: 4,
  thu: 4,
  viernes: 5,
  vie: 5,
  friday: 5,
  fri: 5,
  sabado: 6,
  sab: 6,
  saturday: 6,
  sat: 6,
};

/** Default time when only a day is given. */
const DEFAULT_HOUR = 9;
/** "@hoy" without a time means this evening. */
const TODAY_HOUR = 18;

function fold(text: string): string {
  return text.toLowerCase().normalize("NFKD").replace(/[̀-ͯ]/g, "");
}

/** "15:00", "15", "15h", "3pm", "3:30pm" → [hours, minutes]. */
function parseTime(text: string): [number, number] | null {
  const match = fold(text).match(/^(\d{1,2})(?::(\d{2}))?\s*(am|pm|h|hrs?)?$/);
  if (!match) return null;
  let hours = Number(match[1]);
  const minutes = match[2] ? Number(match[2]) : 0;
  const suffix = match[3];
  // A bare number is only a time with a suffix or minutes ("@15" is ambiguous with a day).
  if (!match[2] && !suffix) return null;
  if (suffix === "pm" && hours < 12) hours += 12;
  if (suffix === "am" && hours === 12) hours = 0;
  if (hours > 23 || minutes > 59) return null;
  return [hours, minutes];
}

/** A day keyword or a dd/mm[/yyyy] date → that day at 00:00, plus whether it was "today". */
function parseDay(
  text: string,
  now: Date,
): { day: Date; isToday: boolean } | null {
  const word = fold(text);
  const today = startOfDay(now);
  if (word === "hoy" || word === "today") return { day: today, isToday: true };
  if (word === "manana" || word === "tomorrow" || word === "tmr") {
    return { day: addDays(today, 1), isToday: false };
  }
  if (word === "pasado") return { day: addDays(today, 2), isToday: false };

  const weekday = WEEKDAYS[word];
  if (weekday !== undefined) {
    // Always the next one, never today.
    const diff = (weekday - today.getDay() + 7) % 7 || 7;
    return { day: addDays(today, diff), isToday: false };
  }

  const date = word.match(/^(\d{1,2})[/-](\d{1,2})(?:[/-](\d{2}|\d{4}))?$/);
  if (date) {
    const dayOfMonth = Number(date[1]);
    const month = Number(date[2]) - 1;
    let year = date[3] ? Number(date[3]) : today.getFullYear();
    if (year < 100) year += 2000;
    let day = new Date(year, month, dayOfMonth);
    if (day.getMonth() !== month || day.getDate() !== dayOfMonth) return null; // e.g. 31/02
    // Without a year, a date already past means next year.
    if (!date[3] && day < today) day = new Date(year + 1, month, dayOfMonth);
    return { day, isToday: false };
  }
  return null;
}

/**
 * Pulls priority and due date shortcuts out of a quick-add text:
 *   "Call Ana !urgent @tomorrow 15:00" → title "Call Ana", urgent, tomorrow 15:00
 * Priority: !urgent !high !normal !low, their first letter (!u), or !!! / !!.
 * Due: @hoy/@today, @mañana/@tomorrow, @pasado, a weekday (@viernes, @fri),
 * @dd/mm[/yyyy], optionally followed by a time (15:00, 3pm, 15h); or just @15:00.
 * Unrecognised tokens stay in the title, and if nothing but shortcuts is left,
 * the whole text is used as the title.
 */
export function parseQuickAdd(input: string, now = new Date()): ParsedTask {
  const tokens = input.trim().split(/\s+/).filter(Boolean);
  const words: string[] = [];
  let priority: TaskPriority | null = null;
  let day: { day: Date; isToday: boolean } | null = null;
  let time: [number, number] | null = null;

  for (let i = 0; i < tokens.length; i++) {
    const token = tokens[i]!;
    const lower = fold(token);

    if (lower in PRIORITY_TOKENS) {
      priority = PRIORITY_TOKENS[lower]!;
      continue;
    }

    if (token.startsWith("@") && token.length > 1) {
      const value = token.slice(1);
      const asTime = parseTime(value);
      if (asTime) {
        time = asTime;
        continue;
      }
      const asDay = parseDay(value, now);
      if (asDay) {
        day = asDay;
        // A time right after the day: "@mañana 15:00".
        const next = tokens[i + 1];
        const nextTime = next ? parseTime(next) : null;
        if (nextTime) {
          time = nextTime;
          i++;
        }
        continue;
      }
    }
    words.push(token);
  }

  const title = words.join(" ");
  if (!title) return { title: input.trim(), priority: null, dueAt: null };

  let dueAt: Date | null = null;
  if (day && time) {
    dueAt = atHour(day.day, time[0], time[1]);
  } else if (day) {
    dueAt = atHour(day.day, day.isToday ? TODAY_HOUR : DEFAULT_HOUR);
    // "@hoy" after 18:00 → the next full hour instead of the past.
    if (day.isToday && dueAt <= now) {
      dueAt = new Date(now);
      dueAt.setHours(now.getHours() + 1, 0, 0, 0);
    }
  } else if (time) {
    // Only a time: today, or tomorrow if it has already passed.
    dueAt = atHour(startOfDay(now), time[0], time[1]);
    if (dueAt <= now) dueAt = addDays(dueAt, 1);
  }

  return { title, priority, dueAt };
}
