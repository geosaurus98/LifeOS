"use client";

import clsx from "clsx";
import { CalendarPlus, Pause, Pencil, Play, Plus } from "lucide-react";
import Link from "next/link";
import { useEffect, useMemo, useState } from "react";
import { HabitLogError, logHabit, pauseHabit, removeHabitLog, resumeHabit } from "@/db/repo";
import type { Goal, Habit, HabitLog } from "@/domain/schemas";
import { earliestLogDate, sortHabits, summariseHabit, yearLine, type HabitSummary } from "@/engine/habits";
import { useGoals, useHabitLogs, useHabits } from "@/hooks/useData";
import { formatDay } from "@/lib/time";
import { Badge, Button, EmptyState, Field, IconButton, Input, Modal, ProgressBar } from "../ui";
import { HabitEditor } from "./HabitEditor";

interface Props {
  today: string;
  /** `card` is the compact dashboard version; `page` adds editing and history. */
  variant: "card" | "page";
}

const UNDO_MS = 8000;

export function HabitList({ today, variant }: Props) {
  const habits = useHabits();
  const logs = useHabitLogs();
  const goals = useGoals();
  const [undo, setUndo] = useState<{ logId: string; label: string } | null>(null);
  const [backdating, setBackdating] = useState<Habit | null>(null);
  const [editor, setEditor] = useState<{ open: boolean; habit?: Habit }>({ open: false });
  const [message, setMessage] = useState<string | null>(null);
  const [busy, setBusy] = useState<string | null>(null);

  const active = useMemo(() => sortHabits(habits.filter((h) => h.status === "active")), [habits]);
  const archived = useMemo(() => sortHabits(habits.filter((h) => h.status === "archived")), [habits]);
  const summaries = useMemo(() => active.map((h) => summariseHabit(h, logs, today)), [active, logs, today]);
  const goalById = useMemo(() => new Map(goals.map((g) => [g.id, g])), [goals]);

  // The undo prompt disappears by itself so it never lingers on a phone screen.
  useEffect(() => {
    if (!undo) return;
    const t = setTimeout(() => setUndo(null), UNDO_MS);
    return () => clearTimeout(t);
  }, [undo]);

  async function logNow(h: Habit, date?: string) {
    setBusy(h.id);
    setMessage(null);
    try {
      const log = await logHabit(h.id, date);
      setUndo({ logId: log.id, label: date && date !== today ? `${h.title} on ${formatDay(date)}` : h.title });
      return true;
    } catch (e) {
      setMessage(e instanceof HabitLogError ? e.message : "Could not save that. Try again.");
      return false;
    } finally {
      setBusy(null);
    }
  }

  const add = (
    <Button variant="primary" size={variant === "card" ? "sm" : "md"} onClick={() => setEditor({ open: true })}>
      <Plus className="size-4" aria-hidden /> New resolution
    </Button>
  );

  return (
    <div>
      {active.length === 0 ? (
        <EmptyState title="No resolutions yet" action={variant === "page" ? add : <Link href="/resolutions" className="inline-flex min-h-9 items-center rounded-lg border border-line px-3 text-xs font-medium hover:bg-surface2">Add a resolution</Link>}>
          Pick something to repeat, choose how many times per week or month, and log it with one tap.
        </EmptyState>
      ) : (
        <ul className={clsx("divide-y divide-line/60", variant === "page" && "rounded-xl border border-line bg-surface")}>
          {summaries.map((s) => (
            <HabitRow
              key={s.habit.id}
              s={s}
              goal={s.habit.goalId ? goalById.get(s.habit.goalId) : undefined}
              logs={logs}
              variant={variant}
              busy={busy === s.habit.id}
              onLog={() => void logNow(s.habit)}
              onBackdate={() => setBackdating(s.habit)}
              onEdit={() => setEditor({ open: true, habit: s.habit })}
              onTogglePause={() => void (s.paused ? resumeHabit(s.habit.id) : pauseHabit(s.habit.id))}
            />
          ))}
        </ul>
      )}

      {/* Announced politely to screen readers; a tap on Undo removes exactly that one log. */}
      <div aria-live="polite" className="px-4">
        {undo ? (
          <div className="mt-2 flex items-center justify-between gap-2 rounded-lg bg-surface2 px-3 py-2 text-sm">
            <span className="min-w-0 truncate">Logged {undo.label}</span>
            <Button
              size="sm"
              variant="primary"
              onClick={async () => {
                await removeHabitLog(undo.logId);
                setUndo(null);
              }}
            >
              Undo
            </Button>
          </div>
        ) : null}
        {message ? (
          <p role="alert" className="mt-2 text-sm text-danger">
            {message}
          </p>
        ) : null}
      </div>

      {variant === "card" && active.length > 0 ? (
        <div className="flex items-center justify-between px-4 pt-2">
          <Link href="/resolutions" className="text-xs font-medium text-accent hover:underline">
            Manage resolutions
          </Link>
        </div>
      ) : null}

      {variant === "page" && archived.length > 0 ? (
        <details className="mt-6">
          <summary className="cursor-pointer text-sm font-semibold">Archived ({archived.length})</summary>
          <ul className="mt-2 divide-y divide-line/60 rounded-xl border border-line bg-surface">
            {archived.map((h) => (
              <li key={h.id} className="flex items-center justify-between gap-2 px-4 py-2">
                <span className="min-w-0 truncate text-sm">{h.title}</span>
                <Button size="sm" onClick={() => setEditor({ open: true, habit: h })}>
                  Open
                </Button>
              </li>
            ))}
          </ul>
        </details>
      ) : null}

      <HabitEditor open={editor.open} habit={editor.habit} onClose={() => setEditor({ open: false })} />
      <BackdateDialog
        habit={backdating}
        today={today}
        onClose={() => setBackdating(null)}
        onLog={async (date) => {
          if (!backdating) return false;
          return logNow(backdating, date);
        }}
      />
    </div>
  );
}

function HabitRow({
  s,
  goal,
  logs,
  variant,
  busy,
  onLog,
  onBackdate,
  onEdit,
  onTogglePause,
}: {
  s: HabitSummary;
  goal: Goal | undefined;
  logs: HabitLog[];
  variant: "card" | "page";
  busy: boolean;
  onLog: () => void;
  onBackdate: () => void;
  onEdit: () => void;
  onTogglePause: () => void;
}) {
  const { habit } = s;
  const unit = habit.period === "week" ? "week" : "month";
  const pct = Math.min(100, Math.round((s.count / s.target) * 100));
  return (
    <li className="space-y-2 px-4 py-3" aria-label={habit.title}>
      <div className="flex items-start justify-between gap-2">
        <div className="min-w-0">
          <p className="truncate text-sm font-medium">{habit.title}</p>
          <p className="text-xs text-muted">
            <span data-testid="habit-progress">
              {s.count} of {s.target} this {unit}
            </span>
            {s.met ? " · done" : s.atRisk ? ` · ${s.remaining} to go in ${s.daysLeft} ${s.daysLeft === 1 ? "day" : "days"}` : ""}
          </p>
        </div>
        <div className="flex shrink-0 flex-wrap justify-end gap-1">
          {s.paused ? <Badge tone="warn">Paused</Badge> : null}
          {s.streak > 0 ? <Badge tone="ok">{s.streak} {unit} streak</Badge> : null}
          {variant === "page" ? (
            <IconButton label={`Edit ${habit.title}`} className="-my-1.5 -mr-2" onClick={onEdit}>
              <Pencil className="size-4" aria-hidden />
            </IconButton>
          ) : null}
        </div>
      </div>
      <ProgressBar value={pct} label={`${habit.title} progress this ${unit}`} tone={s.met ? "ok" : s.atRisk ? "warn" : "accent"} />
      <p className="text-xs text-muted">
        {s.year.total > 0 || s.year.skipped > 0 ? yearLine(s) : `Counting from ${formatDay(habit.startDate)}`}
        {goal ? (
          <>
            {" · "}
            <Link href="/goals" className="text-accent hover:underline">
              {goal.title}
            </Link>
          </>
        ) : null}
      </p>
      <div className="flex flex-wrap items-center gap-2">
        <Button variant="primary" className="min-h-11 flex-1 sm:flex-none" disabled={busy} aria-label={`Log ${habit.title}`} onClick={onLog}>
          <Plus className="size-4" aria-hidden /> Log today
        </Button>
        <Button className="min-h-11" aria-label={`Log ${habit.title} for another day`} onClick={onBackdate}>
          <CalendarPlus className="size-4" aria-hidden /> Other day
        </Button>
        <Button className="min-h-11" aria-label={`${s.paused ? "Resume" : "Pause"} ${habit.title}`} onClick={onTogglePause}>
          {s.paused ? <Play className="size-4" aria-hidden /> : <Pause className="size-4" aria-hidden />}
          <span className="max-sm:sr-only">{s.paused ? "Resume" : "Pause"}</span>
        </Button>
      </div>
      {variant === "page" ? <History habitId={habit.id} logs={logs} /> : null}
    </li>
  );
}

function History({ habitId, logs }: { habitId: string; logs: HabitLog[] }) {
  const mine = useMemo(() => logs.filter((l) => l.habitId === habitId).sort((a, b) => b.date.localeCompare(a.date) || b.createdAt.localeCompare(a.createdAt)), [logs, habitId]);
  if (mine.length === 0) return null;
  return (
    <details>
      <summary className="cursor-pointer text-xs font-medium text-muted">History ({mine.length})</summary>
      <ul className="mt-1 max-h-48 divide-y divide-line/60 overflow-y-auto rounded-lg border border-line">
        {mine.slice(0, 60).map((l) => (
          <li key={l.id} className="flex items-center justify-between gap-2 px-3 py-1">
            <span className="text-sm">{formatDay(l.date)}</span>
            <Button size="sm" variant="ghost" aria-label={`Remove log on ${formatDay(l.date)}`} onClick={() => void removeHabitLog(l.id)}>
              Remove
            </Button>
          </li>
        ))}
      </ul>
    </details>
  );
}

function BackdateDialog({ habit, today, onClose, onLog }: { habit: Habit | null; today: string; onClose: () => void; onLog: (date: string) => Promise<boolean> }) {
  return (
    <Modal open={habit !== null} onClose={onClose} title="Log for another day">
      {habit ? <BackdateForm key={habit.id} habit={habit} today={today} onClose={onClose} onLog={onLog} /> : null}
    </Modal>
  );
}

function BackdateForm({ habit, today, onClose, onLog }: { habit: Habit; today: string; onClose: () => void; onLog: (date: string) => Promise<boolean> }) {
  const [date, setDate] = useState(today);
  return (
    <form
      className="space-y-3"
      onSubmit={async (e) => {
        e.preventDefault();
        if (await onLog(date)) onClose();
      }}
    >
      <p className="text-sm text-muted">{habit.title}</p>
      <Field label="Date" hint={`From ${formatDay(earliestLogDate(habit))} up to today.`}>
        <Input type="date" value={date} min={earliestLogDate(habit)} max={today} onChange={(e) => setDate(e.target.value)} required />
      </Field>
      <div className="flex justify-end gap-2">
        <Button onClick={onClose}>Cancel</Button>
        <Button type="submit" variant="primary">
          Log
        </Button>
      </div>
    </form>
  );
}
