"use client";

import { useMemo, useState } from "react";
import { CONTEXTS, type Recurrence, type Task } from "@/domain/schemas";
import { createTask, deleteTask, updateTask } from "@/db/repo";
import { isOpen } from "@/engine/prioritise";
import { linksToText, parseLinks } from "@/lib/links";
import { useGoals, useProjects, useTasks } from "@/hooks/useData";
import { Button, Field, Input, Modal, Select, Textarea } from "./ui";

const WEEKDAY_LABELS = ["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"];

interface Props {
  open: boolean;
  task?: Task;
  defaults?: Partial<Task>;
  onClose: () => void;
}

export function TaskEditor({ open, task, defaults, onClose }: Props) {
  // Remount the form whenever a different task is opened so state never leaks between edits.
  return (
    <Modal open={open} onClose={onClose} title={task ? "Edit task" : "New task"} wide>
      {open ? <TaskForm key={task?.id ?? "new"} task={task} defaults={defaults} onClose={onClose} /> : null}
    </Modal>
  );
}

function TaskForm({ task, defaults, onClose }: Omit<Props, "open">) {
  const projects = useProjects();
  const goals = useGoals();
  const allTasks = useTasks();
  const init = { ...defaults, ...task } as Partial<Task>;

  const [title, setTitle] = useState(init.title ?? "");
  const [notes, setNotes] = useState(init.notes ?? "");
  const [status, setStatus] = useState<Task["status"]>(init.status ?? "todo");
  const [importance, setImportance] = useState(init.importance ?? 2);
  const [due, setDue] = useState(init.due ?? "");
  const [scheduled, setScheduled] = useState(init.scheduled ?? "");
  const [estimate, setEstimate] = useState(init.estimateMin ? String(init.estimateMin) : "");
  const [energy, setEnergy] = useState<Task["energy"]>(init.energy ?? "medium");
  const [context, setContext] = useState(init.context ?? "");
  const [projectId, setProjectId] = useState(init.projectId ?? "");
  const [goalId, setGoalId] = useState(init.goalId ?? "");
  const [dependsOn, setDependsOn] = useState<string[]>(init.dependsOn ?? []);
  const [freq, setFreq] = useState<Recurrence["freq"] | "">(init.recurrence?.freq ?? "");
  const [interval, setIntervalN] = useState(init.recurrence?.interval ?? 1);
  const [weekdays, setWeekdays] = useState<number[]>(init.recurrence?.weekdays ?? []);
  const [links, setLinks] = useState(linksToText(init.links ?? []));
  const [error, setError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);

  const candidates = useMemo(() => allTasks.filter((t) => t.id !== task?.id && isOpen(t)).sort((a, b) => a.title.localeCompare(b.title)), [allTasks, task?.id]);

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    setSaving(true);
    const patch = {
      title,
      notes,
      status,
      importance,
      due: due || null,
      scheduled: scheduled || null,
      estimateMin: estimate ? Number(estimate) : null,
      energy,
      context: (context || null) as Task["context"],
      projectId: projectId || null,
      goalId: goalId || null,
      dependsOn,
      recurrence: freq ? { freq, interval, weekdays: freq === "weekly" && weekdays.length ? weekdays : undefined } : null,
      links: parseLinks(links),
      completedAt: status === "done" ? (task?.completedAt ?? new Date().toISOString()) : null,
    } satisfies Partial<Task>;
    try {
      if (task) await updateTask(task.id, patch);
      else await createTask(patch);
      onClose();
    } catch (err) {
      setError(err instanceof Error ? err.message.replace(/^\[|\]$/g, "") : "Could not save the task.");
    } finally {
      setSaving(false);
    }
  }

  return (
    <form onSubmit={submit} className="space-y-3">
      <Field label="Title">
        <Input autoFocus required value={title} onChange={(e) => setTitle(e.target.value)} maxLength={300} />
      </Field>
      <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
        <Field label="Status">
          <Select value={status} onChange={(e) => setStatus(e.target.value as Task["status"])}>
            <option value="inbox">Inbox</option>
            <option value="todo">To do</option>
            <option value="doing">In progress</option>
            <option value="done">Done</option>
            <option value="cancelled">Cancelled</option>
          </Select>
        </Field>
        <Field label="Importance">
          <Select value={importance} onChange={(e) => setImportance(Number(e.target.value))}>
            <option value={1}>1 · Low</option>
            <option value={2}>2 · Normal</option>
            <option value={3}>3 · High</option>
            <option value={4}>4 · Critical</option>
          </Select>
        </Field>
        <Field label="Due">
          <Input type="date" value={due} onChange={(e) => setDue(e.target.value)} />
        </Field>
        <Field label="Scheduled for">
          <Input type="date" value={scheduled} onChange={(e) => setScheduled(e.target.value)} />
        </Field>
        <Field label="Estimate (min)">
          <Input type="number" min={1} max={1440} inputMode="numeric" value={estimate} onChange={(e) => setEstimate(e.target.value)} />
        </Field>
        <Field label="Energy needed">
          <Select value={energy} onChange={(e) => setEnergy(e.target.value as Task["energy"])}>
            <option value="low">Low</option>
            <option value="medium">Medium</option>
            <option value="high">High</option>
          </Select>
        </Field>
        <Field label="Context">
          <Select value={context} onChange={(e) => setContext(e.target.value)}>
            <option value="">None</option>
            {CONTEXTS.map((c) => (
              <option key={c} value={c}>
                {c[0]?.toUpperCase() + c.slice(1)}
              </option>
            ))}
          </Select>
        </Field>
        <Field label="Project">
          <Select value={projectId} onChange={(e) => setProjectId(e.target.value)}>
            <option value="">None</option>
            {projects.filter((p) => p.status !== "archived").map((p) => (
              <option key={p.id} value={p.id}>
                {p.name}
              </option>
            ))}
          </Select>
        </Field>
      </div>
      <Field label="Goal">
        <Select value={goalId} onChange={(e) => setGoalId(e.target.value)}>
          <option value="">None</option>
          {goals.filter((g) => g.status === "active").map((g) => (
            <option key={g.id} value={g.id}>
              {g.title}
            </option>
          ))}
        </Select>
      </Field>

      <fieldset className="rounded-lg border border-line p-3">
        <legend className="px-1 text-xs font-medium text-muted">Repeat</legend>
        <div className="flex flex-wrap items-end gap-3">
          <Field label="Frequency">
            <Select value={freq} onChange={(e) => setFreq(e.target.value as typeof freq)}>
              <option value="">Does not repeat</option>
              <option value="daily">Daily</option>
              <option value="weekly">Weekly</option>
              <option value="monthly">Monthly</option>
            </Select>
          </Field>
          {freq ? (
            <Field label="Every">
              <Input type="number" min={1} max={52} className="w-20" value={interval} onChange={(e) => setIntervalN(Math.max(1, Number(e.target.value) || 1))} />
            </Field>
          ) : null}
          {freq === "weekly" ? (
            <div className="flex flex-wrap gap-1" role="group" aria-label="Weekdays">
              {WEEKDAY_LABELS.map((l, i) => {
                const d = i + 1;
                const on = weekdays.includes(d);
                return (
                  <button
                    type="button"
                    key={l}
                    aria-pressed={on}
                    onClick={() => setWeekdays(on ? weekdays.filter((x) => x !== d) : [...weekdays, d])}
                    className={`min-h-9 rounded-md border px-2 text-xs ${on ? "border-accent bg-accent-soft text-accent" : "border-line text-muted"}`}
                  >
                    {l}
                  </button>
                );
              })}
            </div>
          ) : null}
        </div>
      </fieldset>

      <Field label="Depends on" hint="This task stays out of suggestions until these are done.">
        <select
          multiple
          value={dependsOn}
          onChange={(e) => setDependsOn(Array.from(e.target.selectedOptions, (o) => o.value))}
          className="min-h-24 w-full rounded-lg border border-line bg-surface px-2 py-1 text-sm"
        >
          {candidates.map((t) => (
            <option key={t.id} value={t.id}>
              {t.title}
            </option>
          ))}
        </select>
      </Field>
      <Field label="Links" hint="One URL per line: Notion pages, calendar events, emails, GitHub issues.">
        <Textarea value={links} onChange={(e) => setLinks(e.target.value)} rows={2} />
      </Field>
      <Field label="Notes">
        <Textarea value={notes} onChange={(e) => setNotes(e.target.value)} rows={3} />
      </Field>

      {error ? <p role="alert" className="text-sm text-danger">{error}</p> : null}
      <div className="flex items-center justify-between gap-2 pt-1">
        {task ? (
          <Button
            variant="danger"
            onClick={async () => {
              if (window.confirm("Delete this task?")) {
                await deleteTask(task.id);
                onClose();
              }
            }}
          >
            Delete
          </Button>
        ) : (
          <span />
        )}
        <div className="flex gap-2">
          <Button onClick={onClose}>Cancel</Button>
          <Button type="submit" variant="primary" disabled={saving}>
            {task ? "Save" : "Add task"}
          </Button>
        </div>
      </div>
    </form>
  );
}
