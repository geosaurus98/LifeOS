"use client";

import { useLiveQuery } from "dexie-react-hooks";
import { useEffect, useState } from "react";
import { getDb } from "@/db/database";
import { getDashboard, getSettings } from "@/db/repo";
import { settingsSchema } from "@/domain/schemas";
import { nzDate } from "@/lib/time";

const empty: never[] = [];

export function useTasks() {
  return useLiveQuery(() => getDb().tasks.toArray(), []) ?? empty;
}
export function useProjects() {
  return useLiveQuery(() => getDb().projects.toArray(), []) ?? empty;
}
export function useGoals() {
  return useLiveQuery(() => getDb().goals.toArray(), []) ?? empty;
}
export function useDecisions() {
  return useLiveQuery(() => getDb().decisions.toArray(), []) ?? empty;
}
export function useApps() {
  return useLiveQuery(async () => (await getDb().apps.toArray()).sort((a, b) => a.sortOrder - b.sortOrder || a.name.localeCompare(b.name)), []) ?? empty;
}
export function useHabits() {
  return useLiveQuery(() => getDb().habits.toArray(), []) ?? empty;
}
export function useHabitLogs() {
  return useLiveQuery(() => getDb().habitLogs.toArray(), []) ?? empty;
}
export function useRepoClasses() {
  return useLiveQuery(() => getDb().repoClasses.toArray(), []) ?? empty;
}
export function useSettings() {
  return useLiveQuery(() => getSettings(), []) ?? settingsSchema.parse({ version: 1 });
}
export function useDashboardConfig() {
  return useLiveQuery(() => getDashboard(), []);
}
export function useHasDemo() {
  return useLiveQuery(async () => {
    const db = getDb();
    const [a, b, c] = await Promise.all([db.tasks.where("origin").equals("demo").count(), db.projects.where("origin").equals("demo").count(), db.external.filter((x) => x.provenance.source === "demo").count()]);
    return a + b + c > 0;
  }, []);
}

/** Current instant, refreshed every 30 seconds, so "today" rolls over at NZ midnight. */
export function useNow(): Date {
  const [now, setNow] = useState(() => new Date());
  useEffect(() => {
    const t = setInterval(() => setNow(new Date()), 30_000);
    return () => clearInterval(t);
  }, []);
  return now;
}

export function useToday(): string {
  return nzDate(useNow());
}

/** Everything most screens need, with `today` in Pacific/Auckland. */
export function useWorkspace() {
  const now = useNow();
  const tasks = useTasks();
  const projects = useProjects();
  const goals = useGoals();
  const decisions = useDecisions();
  const settings = useSettings();
  return { now, today: nzDate(now), tasks, projects, goals, decisions, settings };
}
