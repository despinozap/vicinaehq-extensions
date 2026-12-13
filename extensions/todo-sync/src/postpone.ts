export type PostponeOption = { title: string; date: Date };

const SLOT_MINUTES = 30;
const MS_PER_MINUTE = 60_000;

const RELATIVE_PRESETS: { title: string; hours: number }[] = [
  { title: "1 Hour", hours: 1 },
  { title: "3 Hours", hours: 3 },
  { title: "6 Hours", hours: 6 },
  { title: "24 Hours", hours: 24 },
];

const FIXED_PRESETS: {
  title: string;
  dayOffset: number;
  hours: number;
  minutes: number;
}[] = [
  { title: "This Evening", dayOffset: 0, hours: 18, minutes: 0 },
  { title: "Tonight", dayOffset: 0, hours: 21, minutes: 30 },
  { title: "Tomorrow Morning", dayOffset: 1, hours: 9, minutes: 0 },
];

export function ceilToHalfHour(date: Date): Date {
  const next = new Date(date);
  const intoHourMs =
    next.getMinutes() * MS_PER_MINUTE +
    next.getSeconds() * 1000 +
    next.getMilliseconds();
  const slots = Math.ceil(intoHourMs / (SLOT_MINUTES * MS_PER_MINUTE));
  next.setMinutes(slots * SLOT_MINUTES, 0, 0);
  return next;
}

/** Wall-clock hours after `from`, rounded up to the next half hour. */
export function postponeDueAt(from: Date, hours: number): Date {
  const next = new Date(from);
  next.setHours(next.getHours() + hours);
  return ceilToHalfHour(next);
}

function fixedOptions(now: Date): PostponeOption[] {
  return FIXED_PRESETS.map(({ title, dayOffset, hours, minutes }) => {
    const date = new Date(now);
    date.setDate(date.getDate() + dayOffset);
    date.setHours(hours, minutes, 0, 0);
    return { title, date };
  }).filter(({ date }) => date.getTime() > now.getTime());
}

/** Every option counts from now, in timeline order; a fixed one wins a tie. */
export function postponeOptions(now = new Date()): PostponeOption[] {
  const fixed = fixedOptions(now);
  const fixedTimes = new Set(fixed.map(({ date }) => date.getTime()));
  const relative = RELATIVE_PRESETS.map(({ title, hours }) => ({
    title,
    date: postponeDueAt(now, hours),
  })).filter(({ date }) => !fixedTimes.has(date.getTime()));

  return [...relative, ...fixed].sort(
    (a, b) => a.date.getTime() - b.date.getTime(),
  );
}
