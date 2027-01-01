"use client";

import { useState } from "react";
import { archiveHabit, createHabit, deleteHabit, updateHabit } from "@/db/repo";
import { habitSchema, type Habit, type HabitPeriod, type PauseRange } from "@/domain/schemas";
import { useGoals } from "@/hooks/useData";
import { formatDay, nzDate } from "@/lib/time";
import { Button, Field, Input, Modal, Segmented, Select, Textarea } from "../ui";

interface Props {
  open: boolean;
  habit?: Habit;
  onClose: () => void;
}

export function HabitEditor({ open, habit, onClose }: Props) {
  // Remount the form whenever a different habit is opened so state never leaks between edits.
  return (
    <Modal open={open} onClose={onClose} title={habit ? "Edit resolution" : "New resolution"}>
      {open ? <HabitForm key={habit?.id ?? "new"} habit={habit} onClose={onClose} /> : null}
    </Modal>
  );
}

function pauseLabel(p: PauseRange): string {
  return p.to === null ? `From ${formatDay(p.from)}, until resumed` : `${formatDay(p.from)} to ${formatDay(p.to)}`;
}

function HabitForm({ habit, onClose }: Omit<Props, "open">) {
  const goals = useGoals();
  const today = nzDate();
  const [title, setTitle] = useState(habit?.title ?? "");
  const [period, setPeriod] = useState<HabitPeriod>(habit?.period ?? "week");
  const [target, setTarget] = useState(String(habit?.target ?? 3));
  const [goalId, setGoalId] = useState(habit?.goalId ?? "");
  const [startDate, setStartDate] = useState(habit?.startDate ?? today);
  const [notes, setNotes] = useState(habit?.notes ?? "");
  const [pauses, setPauses] = useState<PauseRange[]>(habit?.pauses ?? []);
  const [pauseFrom, setPauseFrom] = useState(today);
  const [pauseTo, setPauseTo] = useState("");
  const [error, setError] = useState<string | null>(null);

  const activeGoals = goals.filter((g) => g.status === "active" || g.id === habit?.goalId);

  function addPause() {
    if (!pauseFrom) return setError("Choose when the pause starts.");
    if (pauseTo && pauseTo < pauseFrom) return setError("A pause cannot end before it starts.");
    setError(null);
    setPauses((p) => [...p, { from: pauseFrom, to: pauseTo || null }].sort((a, b) => a.from.localeCompare(b.from)));
    setPauseTo("");
  }

  async function save() {
    const fields = { title, period, target: Number(target), goalId: goalId || null, startDate, notes, pauses };
    const parsed = habitSchema.pick({ title: true, period: true, target: true, goalId: true, startDate: true, notes: true, pauses: true }).safeParse(fields);
    if (!parsed.success) return setError(parsed.error.issues[0]?.message ?? "Check the form.");
    try {
      if (habit) await updateHabit(habit.id, parsed.data);
      else await createHabit(parsed.data);
      onClose();
    } catch (e) {
      setError(e instanceof Error ? e.message : "Could not save.");
    }
  }

  return (
    <form
      className="space-y-3"
      onSubmit={(e) => {
        e.preventDefault();
        void save();
      }}
    >
      <Field label="Resolution">
        <Input value={title} onChange={(e) => setTitle(e.target.value)} maxLength={120} placeholder="What will you do?" autoFocus required />
      </Field>
      <div className="grid grid-cols-2 gap-3">
        <div className="space-y-1">
          <span className="text-xs font-medium text-muted">Target is per</span>
          <div>
            <Segmented<HabitPeriod> label="Period" value={period} onChange={setPeriod} options={[{ value: "week", label: "Week" }, { value: "month", label: "Month" }]} />
          </div>
        </div>
        <Field label={`Times per ${period}`}>
          <Input type="number" inputMode="numeric" min={1} max={100} value={target} onChange={(e) => setTarget(e.target.value)} required />
        </Field>
      </div>
      <Field label="Linked goal (optional)">
        <Select value={goalId} onChange={(e) => setGoalId(e.target.value)}>
          <option value="">None</option>
          {activeGoals.map((g) => (
            <option key={g.id} value={g.id}>
              {g.title}
            </option>
          ))}
        </Select>
      </Field>
      <Field label="Counting from" hint={period === "week" ? "Weeks run Monday to Sunday. The week this date falls in is the first one counted." : "The month this date falls in is the first one counted."}>
        <Input type="date" value={startDate} onChange={(e) => setStartDate(e.target.value)} required />
      </Field>
      <Field label="Notes">
        <Textarea value={notes} onChange={(e) => setNotes(e.target.value)} maxLength={1000} rows={2} />
      </Field>

      <fieldset className="space-y-2 rounded-lg border border-line p-3">
        <legend className="px-1 text-xs font-medium text-muted">Paused periods</legend>
        <p className="text-xs text-muted">A {period} that overlaps a pause and misses its target is skipped: it doesn&apos;t break your streak or count against your yearly total.</p>
        {pauses.length > 0 ? (
          <ul className="space-y-1">
            {pauses.map((p, i) => (
              <li key={`${p.from}-${i}`} className="flex items-center justify-between gap-2 text-sm">
                <span>{pauseLabel(p)}</span>
                <Button size="sm" variant="ghost" aria-label={`Remove pause ${pauseLabel(p)}`} onClick={() => setPauses((all) => all.filter((_, j) => j !== i))}>
                  Remove
                </Button>
              </li>
            ))}
          </ul>
        ) : null}
        <div className="grid grid-cols-2 gap-2">
          <Field label="From">
            <Input type="date" value={pauseFrom} onChange={(e) => setPauseFrom(e.target.value)} />
          </Field>
          <Field label="To (blank = until resumed)">
            <Input type="date" value={pauseTo} min={pauseFrom} onChange={(e) => setPauseTo(e.target.value)} />
          </Field>
        </div>
        <Button size="sm" onClick={addPause}>
          Add pause
        </Button>
      </fieldset>

      {error ? (
        <p role="alert" className="text-sm text-danger">
          {error}
        </p>
      ) : null}

      <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
        <div className="flex gap-2">
          {habit ? (
            <>
              <Button
                variant="secondary"
                onClick={async () => {
                  await archiveHabit(habit.id, habit.status === "active");
                  onClose();
                }}
              >
                {habit.status === "active" ? "Archive" : "Restore"}
              </Button>
              <Button
                variant="danger"
                onClick={async () => {
                  if (!window.confirm(`Delete "${habit.title}" and all of its history? Archive it instead to keep the history.`)) return;
                  await deleteHabit(habit.id);
                  onClose();
                }}
              >
                Delete
              </Button>
            </>
          ) : null}
        </div>
        <div className="flex gap-2">
          <Button onClick={onClose}>Cancel</Button>
          <Button type="submit" variant="primary">
            {habit ? "Save" : "Add"}
          </Button>
        </div>
      </div>
    </form>
  );
}
