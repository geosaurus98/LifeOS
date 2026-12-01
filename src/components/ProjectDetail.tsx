"use client";

import Link from "next/link";
import { useMemo, useState } from "react";
import { PROJECT_CATEGORIES, projectStatusSchema, type Project } from "@/domain/schemas";
import { createProject, createTask, deleteProject, updateProject } from "@/db/repo";
import { assessProject } from "@/engine/projects";
import { linksToText, parseLinks, safeHref } from "@/lib/links";
import { newId } from "@/lib/id";
import { describeDue } from "@/lib/time";
import { useDecisions, useProjects, useTasks, useWorkspace } from "@/hooks/useData";
import { useShell } from "./ShellContext";
import { TaskRow } from "./TaskRow";
import { Badge, Button, Field, Input, Modal, OriginBadge, ProgressBar, Select, Textarea } from "./ui";

export function ProjectDetail({ project, open, onClose }: { project: Project | null; open: boolean; onClose: () => void }) {
  return (
    <Modal open={open} onClose={onClose} title={project ? "Project" : "New project"} wide>
      {open ? <Form key={project?.id ?? "new"} project={project} onClose={onClose} /> : null}
    </Modal>
  );
}

function Form({ project, onClose }: { project: Project | null; onClose: () => void }) {
  const ws = useWorkspace();
  const allProjects = useProjects();
  const tasks = useTasks();
  const decisions = useDecisions();
  const shell = useShell();
  const [name, setName] = useState(project?.name ?? "");
  const [description, setDescription] = useState(project?.description ?? "");
  const [category, setCategory] = useState(project?.category ?? "engineering");
  const [status, setStatus] = useState<Project["status"]>(project?.status ?? "active");
  const [importance, setImportance] = useState(project?.importance ?? 2);
  const [deadline, setDeadline] = useState(project?.deadline ?? "");
  const [milestones, setMilestones] = useState(project?.milestones ?? []);
  const [blockers, setBlockers] = useState((project?.blockers ?? []).join("\n"));
  const [repos, setRepos] = useState((project?.repos ?? []).join("\n"));
  const [links, setLinks] = useState(linksToText(project?.links ?? []));
  const [notionPageId, setNotionPageId] = useState(project?.notionPageId ?? "");
  const [dependsOn, setDependsOn] = useState(project?.dependsOnProjectIds ?? []);
  const [newMilestone, setNewMilestone] = useState("");
  const [newAction, setNewAction] = useState("");
  const [error, setError] = useState<string | null>(null);

  const health = useMemo(() => (project ? assessProject(project, tasks, decisions, ws.today, ws.settings.inactivityDays) : null), [project, tasks, decisions, ws.today, ws.settings.inactivityDays]);
  const mine = project ? tasks.filter((t) => t.projectId === project.id) : [];
  const open = mine.filter((t) => t.status !== "done" && t.status !== "cancelled");
  const linkedDecisions = project ? decisions.filter((d) => d.projectId === project.id && d.status === "open") : [];

  async function save(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    const patch = {
      name, description, category, status, importance,
      deadline: deadline || null,
      milestones,
      blockers: blockers.split("\n").map((b) => b.trim()).filter(Boolean),
      repos: repos.split(/[\s,]+/).map((r) => r.replace(/^https?:\/\/github\.com\//, "").trim()).filter(Boolean),
      links: parseLinks(links),
      notionPageId: notionPageId.trim() || null,
      dependsOnProjectIds: dependsOn,
    };
    try {
      if (project) await updateProject(project.id, patch);
      else await createProject(patch);
      onClose();
    } catch (err) {
      setError(err instanceof Error ? "Check the highlighted values: names, dates and repository names (owner/name)." : "Could not save.");
    }
  }

  return (
    <form onSubmit={save} className="space-y-4">
      {project && health ? (
        <div className="rounded-lg border border-line p-3">
          <div className="mb-2 flex flex-wrap items-center gap-1.5">
            <OriginBadge origin={project.origin} />
            <Badge tone={health.inactiveDays >= ws.settings.inactivityDays ? "warn" : "neutral"}>Last activity {health.inactiveDays === 0 ? "today" : `${health.inactiveDays} days ago`}</Badge>
            {health.reasons.map((r) => <Badge key={r.code} tone={r.severity === 3 ? "danger" : "warn"}>{r.message}</Badge>)}
          </div>
          <div className="flex items-center gap-3"><ProgressBar value={health.progress} label="Project progress" /><span className="text-sm font-medium">{health.progress}%</span></div>
        </div>
      ) : null}

      <div className="grid gap-3 sm:grid-cols-2">
        <Field label="Name" className="sm:col-span-2"><Input required autoFocus value={name} onChange={(e) => setName(e.target.value)} /></Field>
        <Field label="Category">
          <Input list="project-categories" value={category} onChange={(e) => setCategory(e.target.value)} />
          <datalist id="project-categories">{PROJECT_CATEGORIES.map((c) => <option key={c} value={c} />)}</datalist>
        </Field>
        <Field label="Status"><Select value={status} onChange={(e) => setStatus(e.target.value as Project["status"])}>{projectStatusSchema.options.map((s) => <option key={s} value={s}>{s[0]?.toUpperCase() + s.slice(1)}</option>)}</Select></Field>
        <Field label="Priority"><Select value={importance} onChange={(e) => setImportance(Number(e.target.value))}><option value={1}>1 · Low</option><option value={2}>2 · Normal</option><option value={3}>3 · High</option><option value={4}>4 · Critical</option></Select></Field>
        <Field label="Deadline"><Input type="date" value={deadline} onChange={(e) => setDeadline(e.target.value)} /></Field>
      </div>
      <Field label="Description"><Textarea rows={2} value={description} onChange={(e) => setDescription(e.target.value)} /></Field>

      <fieldset className="space-y-2 rounded-lg border border-line p-3">
        <legend className="px-1 text-xs font-medium text-muted">Milestones</legend>
        {milestones.map((m, i) => (
          <div key={m.id} className="flex items-center gap-2">
            <input type="checkbox" aria-label={`${m.title} done`} className="size-4 accent-[var(--accent)]" checked={m.done} onChange={(e) => setMilestones(milestones.map((x, j) => (j === i ? { ...x, done: e.target.checked } : x)))} />
            <span className={`min-w-0 flex-1 truncate text-sm ${m.done ? "text-muted line-through" : ""}`}>{m.title}</span>
            <Input type="date" aria-label={`${m.title} due`} className="w-36" value={m.due ?? ""} onChange={(e) => setMilestones(milestones.map((x, j) => (j === i ? { ...x, due: e.target.value || null } : x)))} />
            <Select aria-label={`${m.title} weight`} className="w-20" value={m.weight} onChange={(e) => setMilestones(milestones.map((x, j) => (j === i ? { ...x, weight: Number(e.target.value) } : x)))}>{[1, 2, 3, 5].map((w) => <option key={w} value={w}>×{w}</option>)}</Select>
            <Button size="sm" variant="ghost" onClick={() => setMilestones(milestones.filter((_, j) => j !== i))} aria-label={`Remove ${m.title}`}>✕</Button>
          </div>
        ))}
        <div className="flex gap-2">
          <Input placeholder="Add a milestone" value={newMilestone} onChange={(e) => setNewMilestone(e.target.value)} onKeyDown={(e) => { if (e.key === "Enter") { e.preventDefault(); if (newMilestone.trim()) { setMilestones([...milestones, { id: newId("m"), title: newMilestone.trim(), done: false, due: null, weight: 1 }]); setNewMilestone(""); } } }} />
          <Button onClick={() => { if (newMilestone.trim()) { setMilestones([...milestones, { id: newId("m"), title: newMilestone.trim(), done: false, due: null, weight: 1 }]); setNewMilestone(""); } }}>Add</Button>
        </div>
      </fieldset>

      {project ? (
        <fieldset className="rounded-lg border border-line">
          <legend className="ml-3 px-1 text-xs font-medium text-muted">Next actions ({open.length} open)</legend>
          <div className="divide-y divide-line/60 pt-1">
            {(health?.nextActions ?? []).map((t) => <TaskRow key={t.id} task={t} today={ws.today} compact />)}
            {open.length > (health?.nextActions.length ?? 0) ? <p className="px-4 py-1.5 text-xs text-muted">+ {open.length - (health?.nextActions.length ?? 0)} more (blocked or lower priority) · <button type="button" className="text-accent hover:underline" onClick={() => shell.editTask(open[0])}>open first task</button></p> : null}
          </div>
          <div className="flex gap-2 p-3">
            <Input placeholder="Add a next action" value={newAction} onChange={(e) => setNewAction(e.target.value)} onKeyDown={async (e) => { if (e.key === "Enter") { e.preventDefault(); if (newAction.trim()) { await createTask({ title: newAction.trim(), projectId: project.id, status: "todo" }); setNewAction(""); } } }} />
            <Button onClick={async () => { if (newAction.trim()) { await createTask({ title: newAction.trim(), projectId: project.id, status: "todo" }); setNewAction(""); } }}>Add</Button>
          </div>
        </fieldset>
      ) : null}

      {linkedDecisions.length > 0 ? (
        <div className="rounded-lg border border-line p-3">
          <h3 className="mb-1 text-xs font-medium text-muted">Outstanding decisions</h3>
          {linkedDecisions.map((d) => <p key={d.id} className="flex justify-between gap-2 text-sm"><span>{d.title}</span>{d.dueBy ? <Badge tone={d.dueBy < ws.today ? "danger" : "neutral"}>{describeDue(d.dueBy, ws.today)}</Badge> : null}</p>)}
          <Link href="/goals#decisions" className="text-xs text-accent hover:underline" onClick={onClose}>Manage decisions</Link>
        </div>
      ) : null}

      <div className="grid gap-3 sm:grid-cols-2">
        <Field label="Blockers" hint="One per line. A project with blockers is flagged."><Textarea rows={2} value={blockers} onChange={(e) => setBlockers(e.target.value)} /></Field>
        <Field label="GitHub repositories" hint="owner/name, separated by spaces or new lines."><Textarea rows={2} value={repos} onChange={(e) => setRepos(e.target.value)} /></Field>
        <Field label="Related documents" hint="One URL per line (Notion, Drive, …)."><Textarea rows={2} value={links} onChange={(e) => setLinks(e.target.value)} /></Field>
        <Field label="Notion page ID" hint="Optional. Used to link this project to a Notion page."><Input value={notionPageId} onChange={(e) => setNotionPageId(e.target.value)} /></Field>
      </div>
      <Field label="Depends on projects">
        <select multiple value={dependsOn} onChange={(e) => setDependsOn(Array.from(e.target.selectedOptions, (o) => o.value))} className="min-h-20 w-full rounded-lg border border-line bg-surface px-2 py-1 text-sm">
          {allProjects.filter((p) => p.id !== project?.id).map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}
        </select>
      </Field>

      {project && (project.repos.length || project.links.length) ? (
        <div className="flex flex-wrap gap-3 text-xs">
          {project.repos.map((r) => <a key={r} className="text-accent hover:underline" href={`https://github.com/${r}`} target="_blank" rel="noopener noreferrer">{r} ↗</a>)}
          {project.links.filter((l) => safeHref(l.url)).map((l) => <a key={l.url} className="text-accent hover:underline" href={l.url} target="_blank" rel="noopener noreferrer">{l.label ?? new URL(l.url).hostname} ↗</a>)}
        </div>
      ) : null}

      {error ? <p role="alert" className="text-sm text-danger">{error}</p> : null}
      <div className="flex items-center justify-between gap-2">
        {project ? <Button variant="danger" onClick={async () => { if (window.confirm("Delete this project? Its tasks are kept but unlinked.")) { await deleteProject(project.id); onClose(); } }}>Delete</Button> : <span />}
        <div className="flex gap-2"><Button onClick={onClose}>Cancel</Button><Button type="submit" variant="primary">{project ? "Save" : "Create project"}</Button></div>
      </div>
    </form>
  );
}
