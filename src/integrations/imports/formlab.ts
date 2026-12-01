/**
 * FormLab backup → small activity snapshot.
 *
 * LifeOS does not copy FormLab's data (foods, recipes, sets). It reads a
 * backup file the user chooses, derives a handful of summary numbers and
 * discards the rest. Rows that do not look right are skipped, never guessed at.
 */
import { z } from "zod";
import { addDays, daysBetween } from "@/lib/time";

export const FORMLAB_FORMAT = "formlab-backup";

export const formLabSnapshotSchema = z.object({
  source: z.literal("formlab"),
  /** When the backup was exported by FormLab. */
  exportedAt: z.string(),
  importedAt: z.string(),
  lastWorkoutDate: z.string().nullable(),
  workoutsLast7Days: z.number().int(),
  workoutsLast28Days: z.number().int(),
  foodLogDaysLast7: z.number().int(),
  latestWeightKg: z.number().nullable(),
  latestWeightDate: z.string().nullable(),
  /** Latest weight minus the closest weigh-in 28+ days earlier; null without enough data. */
  weightChange28DaysKg: z.number().nullable(),
});
export type FormLabSnapshot = z.infer<typeof formLabSnapshotSchema>;

const shape = z.object({ format: z.literal(FORMLAB_FORMAT), exportedAt: z.string(), tables: z.record(z.string(), z.array(z.unknown())) });
const workout = z.object({ status: z.string(), startedAt: z.string() });
const food = z.object({ date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/) });
const body = z.object({ date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/), weightKg: z.number().positive().nullable() });

export class ImportError extends Error {}

function rows<T>(schema: z.ZodType<T>, list: unknown[] | undefined): T[] {
  return (list ?? []).flatMap((r) => {
    const p = schema.safeParse(r);
    return p.success ? [p.data] : [];
  });
}

/** `toNzDate` converts an instant to a NZ calendar date (injected to keep this pure). */
export function summariseFormLab(raw: unknown, today: string, importedAt: string, toNzDate: (iso: string) => string): FormLabSnapshot {
  const parsed = shape.safeParse(raw);
  if (!parsed.success) throw new ImportError("This is not a FormLab backup (expected format “formlab-backup”).");
  const t = parsed.data.tables;

  const workoutDates = rows(workout, t.workouts)
    .filter((w) => w.status === "completed" && !Number.isNaN(Date.parse(w.startedAt)))
    .map((w) => toNzDate(w.startedAt))
    .sort();
  const within = (d: string, days: number) => d <= today && d > addDays(today, -days);

  const foodDays = new Set(rows(food, t.foodLog).map((f) => f.date).filter((d) => within(d, 7)));

  const weights = rows(body, t.body)
    .filter((b): b is { date: string; weightKg: number } => b.weightKg !== null)
    .sort((a, b) => a.date.localeCompare(b.date));
  const latest = weights[weights.length - 1] ?? null;
  const older = latest ? [...weights].reverse().find((w) => daysBetween(w.date, latest.date) >= 28) : undefined;

  return {
    source: "formlab",
    exportedAt: parsed.data.exportedAt,
    importedAt,
    lastWorkoutDate: workoutDates[workoutDates.length - 1] ?? null,
    workoutsLast7Days: workoutDates.filter((d) => within(d, 7)).length,
    workoutsLast28Days: workoutDates.filter((d) => within(d, 28)).length,
    foodLogDaysLast7: foodDays.size,
    latestWeightKg: latest?.weightKg ?? null,
    latestWeightDate: latest?.date ?? null,
    weightChange28DaysKg: latest && older ? Math.round((latest.weightKg - older.weightKg) * 10) / 10 : null,
  };
}
