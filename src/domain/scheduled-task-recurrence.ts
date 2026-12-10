import { z } from "zod";

export const ScheduledTaskRecurrenceSchema = z.object({
  frequency: z.enum(["daily", "weekly"]).describe("dailyは毎日、weeklyはweekdaysで指定した曜日"),
  time: z.string().regex(/^([01]\d|2[0-3]):[0-5]\d$/).describe("実行する現地時刻 HH:mm"),
  weekdays: z.array(z.number().int().min(1).max(7)).min(1).max(7).optional().describe("weeklyでは必須。1=月曜、7=日曜。dailyでは省略する"),
  timeZone: z.string().min(1).max(100).describe("IANAタイムゾーン。例: Asia/Tokyo")
}).strict().superRefine((value, context) => {
  if (value.frequency === "daily" && value.weekdays !== undefined) context.addIssue({ code: "custom", path: ["weekdays"], message: "dailyではweekdaysを指定しない" });
  if (value.frequency === "weekly" && value.weekdays === undefined) context.addIssue({ code: "custom", path: ["weekdays"], message: "weeklyではweekdaysが必要" });
});
export type ScheduledTaskRecurrence = z.infer<typeof ScheduledTaskRecurrenceSchema>;

const parts = (date: Date, timeZone: string): { year: number; month: number; day: number; hour: number; minute: number; weekday: number } => {
  const formatter = new Intl.DateTimeFormat("en-US", { timeZone, year: "numeric", month: "2-digit", day: "2-digit", hour: "2-digit", minute: "2-digit", hourCycle: "h23", weekday: "short" });
  const values = Object.fromEntries(formatter.formatToParts(date).map(({ type, value }) => [type, value]));
  return { year: Number(values.year), month: Number(values.month), day: Number(values.day), hour: Number(values.hour), minute: Number(values.minute), weekday: ["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"].indexOf(String(values.weekday)) + 1 };
};

const zoned = (year: number, month: number, day: number, hour: number, minute: number, timeZone: string): Date => {
  let candidate = new Date(Date.UTC(year, month - 1, day, hour, minute));
  for (let index = 0; index < 2; index += 1) {
    const local = parts(candidate, timeZone);
    const actual = Date.UTC(local.year, local.month - 1, local.day, local.hour, local.minute);
    const wanted = Date.UTC(year, month - 1, day, hour, minute);
    candidate = new Date(candidate.getTime() + wanted - actual);
  }
  return candidate;
};

/** Returns the first occurrence strictly after `after` in the recurrence timezone. */
export function nextScheduledTaskOccurrence(recurrence: ScheduledTaskRecurrence, after: Date): Date {
  const [hour, minute] = recurrence.time.split(":").map(Number);
  const base = parts(after, recurrence.timeZone);
  for (let offset = 0; offset <= 8; offset += 1) {
    const day = new Date(Date.UTC(base.year, base.month - 1, base.day + offset));
    const weekday = day.getUTCDay() === 0 ? 7 : day.getUTCDay();
    if (recurrence.frequency === "weekly" && !(recurrence.weekdays ?? []).includes(weekday)) continue;
    const candidate = zoned(day.getUTCFullYear(), day.getUTCMonth() + 1, day.getUTCDate(), hour ?? 0, minute ?? 0, recurrence.timeZone);
    if (candidate.getTime() > after.getTime()) return candidate;
  }
  throw new Error("Could not calculate next Scheduled Task occurrence");
}
