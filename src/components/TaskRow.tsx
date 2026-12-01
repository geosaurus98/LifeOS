"use client";

import clsx from "clsx";
import { Check, Link2, Repeat } from "lucide-react";
import type { Project, Task } from "@/domain/schemas";
import { completeTaskById, reopenTask } from "@/db/repo";
import { describeDue } from "@/lib/time";
import { useShell } from "./ShellContext";
import { Badge, OriginBadge } from "./ui";

export function TaskRow({ task, today, project, blocked, reasons, compact }: { task: Task; today: string; project?: Project; blocked?: boolean; reasons?: string[]; compact?: boolean }) {
  const shell = useShell();
  const done = task.status === "done";
  const overdue = !done && task.due !== null && task.due < today;
  return (
    <div className={clsx("group flex items-start gap-3 px-4", compact ? "py-1.5" : "py-2")}>
      <button
        type="button"
        role="checkbox"
        aria-checked={done}
        aria-label={done ? `Reopen “${task.title}”` : `Complete “${task.title}”`}
        onClick={() => (done ? reopenTask(task.id) : completeTaskById(task.id))}
        className={clsx("mt-0.5 grid size-5 shrink-0 place-items-center rounded-md border transition-colors", done ? "border-ok bg-ok text-white" : "border-line hover:border-accent")}
      >
        {done ? <Check className="size-3.5" aria-hidden /> : null}
      </button>
      <button type="button" onClick={() => shell.editTask(task)} className="min-w-0 flex-1 text-left">
        <span className={clsx("block truncate text-sm", done && "text-muted line-through")}>{task.title}</span>
        <span className="mt-0.5 flex flex-wrap items-center gap-1">
          {task.due ? <Badge tone={overdue ? "danger" : task.due === today ? "warn" : "neutral"}>{describeDue(task.due, today)}</Badge> : null}
          {task.estimateMin ? <Badge>{task.estimateMin} min</Badge> : null}
          {task.context ? <Badge>{task.context}</Badge> : null}
          {project ? <Badge tone="accent">{project.name}</Badge> : null}
          {blocked ? <Badge tone="warn">Blocked</Badge> : null}
          {task.recurrence ? (
            <Badge>
              <Repeat className="size-3" aria-label="Repeats" />
            </Badge>
          ) : null}
          {task.links.length ? (
            <Badge>
              <Link2 className="size-3" aria-label={`${task.links.length} links`} />
              {task.links.length}
            </Badge>
          ) : null}
          <OriginBadge origin={task.origin} />
        </span>
        {reasons && reasons.length ? <span className="mt-0.5 block truncate text-[11px] text-muted">{reasons.join(" · ")}</span> : null}
      </button>
    </div>
  );
}
