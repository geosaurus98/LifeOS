import { CONTEXTS, type TaskContext } from "@/domain/schemas";
import { addDays, weekday } from "@/lib/time";

export interface QuickAdd {
  title: string;
  due: string | null;
  importance: number | null;
  context: TaskContext | null;
  estimateMin: number | null;
}

const WEEKDAYS: Record<string, number> = {
  mon: 1, monday: 1, tue: 2, tues: 2, tuesday: 2, wed: 3, wednesday: 3,
  thu: 4, thur: 4, thurs: 4, thursday: 4, fri: 5, friday: 5, sat: 6, saturday: 6, sun: 7, sunday: 7,
};

/**
 * Parse shorthand such as `Book flights fri #travel !3 ~45m`.
 *  - `today`, `tomorrow`, weekday names (next occurrence), `YYYY-MM-DD`
 *  - `#context`, `!1`–`!4` importance, `~30m` / `~1h` / `~1h30m` estimate
 */
export function parseQuickAdd(input: string, today: string): QuickAdd {
  const out: QuickAdd = { title: "", due: null, importance: null, context: null, estimateMin: null };
  const kept: string[] = [];
  for (const token of input.trim().split(/\s+/)) {
    const lower = token.toLowerCase();
    let m: RegExpMatchArray | null;
    if (lower === "today") out.due = today;
    else if (lower === "tomorrow" || lower === "tmrw") out.due = addDays(today, 1);
    else if (/^\d{4}-\d{2}-\d{2}$/.test(lower)) out.due = lower;
    else if (WEEKDAYS[lower] !== undefined) {
      const target = WEEKDAYS[lower]!;
      const diff = (target - weekday(today) + 7) % 7 || 7;
      out.due = addDays(today, diff);
    } else if ((m = lower.match(/^#([a-z]+)$/)) && (CONTEXTS as readonly string[]).includes(m[1]!)) out.context = m[1] as TaskContext;
    else if ((m = lower.match(/^!([1-4])$/))) out.importance = Number(m[1]);
    else if ((m = lower.match(/^~(?:(\d+)h)?(?:(\d+)m)?$/)) && (m[1] || m[2])) out.estimateMin = Number(m[1] ?? 0) * 60 + Number(m[2] ?? 0);
    else kept.push(token);
  }
  out.title = kept.join(" ");
  return out;
}
