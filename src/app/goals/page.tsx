"use client";

import { Plus } from "lucide-react";
import { useEffect, useState } from "react";
import { Badge, Button, Card, CardHeader, EmptyState, Field, Input, Modal, OriginBadge, PageHeader, ProgressBar, Select, Textarea } from "@/components/ui";
import { createDecision, createGoal, deleteDecision, deleteGoal, updateDecision, updateGoal } from "@/db/repo";
import { GOAL_AREAS, type Decision, type Goal } from "@/domain/schemas";
import { goalPace, goalProgress } from "@/engine/goals";
import { useWorkspace } from "@/hooks/useData";
import { newId } from "@/lib/id";
import { safeHref } from "@/lib/links";
import { describeDue, formatDay } from "@/lib/time";

const AREA_LABEL: Record<(typeof GOAL_AREAS)[number], string> = { career: "Career", finance: "Finance", travel: "Travel", fitness: "Fitness", engineering: "Engineering", learning: "Learning", social: "Social life", personal: "Personal development" };

export default function GoalsPage() {
  const ws = useWorkspace();
  const [goalEdit, setGoalEdit] = useState<{ open: boolean; goal?: Goal }>({ open: false });
  const [decEdit, setDecEdit] = useState<{ open: boolean; decision?: Decision }>({ open: false });
  const [showClosed, setShowClosed] = useState(false);

  useEffect(() => {
    if (window.location.hash === "#decisions") document.getElementById("decisions")?.scrollIntoView();
  }, []);

  const active = ws.goals.filter((g) => g.status === "active");
  const closed = ws.goals.filter((g) => g.status !== "active");
  const open = ws.decisions.filter((d) => d.status === "open").sort((a, b) => (a.dueBy ?? "9999").localeCompare(b.dueBy ?? "9999"));
  const settled = ws.decisions.filter((d) => d.status !== "open");

  return (
    <>
      <PageHeader title="Goals & decisions" subtitle="Where you are heading, and the choices in the way." actions={<Button variant="primary" onClick={() => setGoalEdit({ open: true })}><Plus className="size-4" aria-hidden /> New goal</Button>} />

      {ws.goals.length === 0 ? (
        <Card><EmptyState title="No goals yet" action={<Button variant="primary" onClick={() => setGoalEdit({ open: true })}>Add a goal</Button>}>Goals can have milestones, a target date and linked projects across career, finance, travel, fitness, engineering, learning, social life and personal development.</EmptyState></Card>
      ) : (
        <div className="space-y-6">
          {GOAL_AREAS.map((area) => {
            const list = active.filter((g) => g.area === area);
            if (!list.length) return null;
            return (
              <section key={area} aria-label={AREA_LABEL[area]}>
                <h2 className="mb-2 text-sm font-semibold">{AREA_LABEL[area]}</h2>
                <div className="grid gap-3 md:grid-cols-2 xl:grid-cols-3">
                  {list.map((g) => {
                    const pr = goalProgress(g, ws.projects, ws.tasks);
                    const pace = goalPace(g, pr, ws.today);
                    const linked = ws.projects.filter((p) => g.projectIds.includes(p.id));
                    return (
                      <Card key={g.id} className="p-3">
                        <div className="flex items-start justify-between gap-2">
                          <button className="min-w-0 text-left" onClick={() => setGoalEdit({ open: true, goal: g })}><span className="block text-sm font-semibold hover:underline">{g.title}</span></button>
                          <span className="flex gap-1"><OriginBadge origin={g.origin} /><Badge tone={pace === "behind" || pace === "overdue" ? "warn" : pace === "on-track" ? "ok" : "neutral"}>{pace === "on-track" ? "On track" : pace === "behind" ? "Behind" : pace === "overdue" ? "Overdue" : "No date"}</Badge></span>
                        </div>
                        <div className="mt-2 flex items-center gap-2"><ProgressBar value={pr} label={`${g.title} progress`} /><span className="text-xs font-medium">{pr}%</span></div>
                        {g.targetDate ? <p className="mt-1.5 text-xs text-muted">Target {formatDay(g.targetDate)} · {describeDue(g.targetDate, ws.today)}</p> : null}
                        {g.milestones.length ? (
                          <ul className="mt-2 space-y-1">
                            {g.milestones.map((m) => (
                              <li key={m.id} className="flex items-center gap-2 text-xs">
                                <input type="checkbox" className="size-4 accent-[var(--accent)]" aria-label={`${m.title} done`} checked={m.done} onChange={(e) => updateGoal(g.id, { milestones: g.milestones.map((x) => (x.id === m.id ? { ...x, done: e.target.checked } : x)) })} />
                                <span className={m.done ? "text-muted line-through" : ""}>{m.title}</span>
                              </li>
                            ))}
                          </ul>
                        ) : null}
                        {linked.length ? <p className="mt-2 flex flex-wrap gap-1">{linked.map((p) => <Badge key={p.id} tone="accent">{p.name}</Badge>)}</p> : null}
                      </Card>
                    );
                  })}
                </div>
              </section>
            );
          })}
          {closed.length ? (
            <div><Button variant="ghost" size="sm" onClick={() => setShowClosed(!showClosed)}>{showClosed ? "Hide" : "Show"} achieved and dropped ({closed.length})</Button>
              {showClosed ? <ul className="mt-2 space-y-1 text-sm">{closed.map((g) => <li key={g.id}><button className="hover:underline" onClick={() => setGoalEdit({ open: true, goal: g })}>{g.title}</button> <Badge>{g.status}</Badge></li>)}</ul> : null}
            </div>
          ) : null}
        </div>
      )}

      <section id="decisions" className="mt-8 scroll-mt-16" aria-label="Decisions">
        <Card>
          <CardHeader title="Decisions awaiting action" hint="Analysis lives in DecisionLab. LifeOS only tracks that a decision exists, when it is due and what you chose." action={<Button size="sm" onClick={() => setDecEdit({ open: true })}><Plus className="size-4" aria-hidden /> Add</Button>} />
          {open.length === 0 ? <EmptyState title="No open decisions">Record choices you are putting off so they stay visible.</EmptyState> : (
            <ul className="divide-y divide-line/60 pb-2">
              {open.map((d) => {
                const proj = ws.projects.find((p) => p.id === d.projectId);
                return (
                  <li key={d.id} className="flex flex-wrap items-center justify-between gap-2 px-4 py-2.5">
                    <button className="min-w-0 flex-1 basis-56 text-left" onClick={() => setDecEdit({ open: true, decision: d })}>
                      <span className="block text-sm font-medium">{d.title}</span>
                      <span className="mt-0.5 flex flex-wrap gap-1"><OriginBadge origin={d.origin} />{d.dueBy ? <Badge tone={d.dueBy < ws.today ? "danger" : "neutral"}>{describeDue(d.dueBy, ws.today)}</Badge> : null}{proj ? <Badge tone="accent">{proj.name}</Badge> : null}</span>
                    </button>
                    <span className="flex items-center gap-2">
                      {d.decisionLabUrl && safeHref(d.decisionLabUrl) ? <a href={d.decisionLabUrl} target="_blank" rel="noopener noreferrer" className="text-xs font-medium text-accent hover:underline">Analyse in DecisionLab ↗</a> : null}
                      <Button size="sm" onClick={() => setDecEdit({ open: true, decision: { ...d, status: "decided" } })}>Decide</Button>
                    </span>
                  </li>
                );
              })}
            </ul>
          )}
          {settled.length ? <details className="border-t border-line px-4 py-2 text-sm"><summary className="cursor-pointer text-xs font-medium text-muted">Decided or dropped ({settled.length})</summary><ul className="mt-2 space-y-1">{settled.map((d) => <li key={d.id}><button className="hover:underline" onClick={() => setDecEdit({ open: true, decision: d })}>{d.title}</button> <Badge>{d.status}</Badge>{d.outcome ? <span className="text-xs text-muted"> — {d.outcome}</span> : null}</li>)}</ul></details> : null}
        </Card>
      </section>

      <GoalModal open={goalEdit.open} goal={goalEdit.goal} onClose={() => setGoalEdit({ open: false })} />
      <DecisionModal open={decEdit.open} decision={decEdit.decision} onClose={() => setDecEdit({ open: false })} />
    </>
  );
}

function GoalModal({ open, goal, onClose }: { open: boolean; goal?: Goal; onClose: () => void }) {
  return <Modal open={open} onClose={onClose} title={goal ? "Edit goal" : "New goal"} wide>{open ? <GoalForm key={goal?.id ?? "new"} goal={goal} onClose={onClose} /> : null}</Modal>;
}

function GoalForm({ goal, onClose }: { goal?: Goal; onClose: () => void }) {
  const ws = useWorkspace();
  const [title, setTitle] = useState(goal?.title ?? "");
  const [area, setArea] = useState<Goal["area"]>(goal?.area ?? "career");
  const [description, setDescription] = useState(goal?.description ?? "");
  const [targetDate, setTargetDate] = useState(goal?.targetDate ?? "");
  const [status, setStatus] = useState<Goal["status"]>(goal?.status ?? "active");
  const [projectIds, setProjectIds] = useState(goal?.projectIds ?? []);
  const [milestones, setMilestones] = useState(goal?.milestones ?? []);
  const [newMs, setNewMs] = useState("");
  const [error, setError] = useState<string | null>(null);
  const addMs = () => { if (newMs.trim()) { setMilestones([...milestones, { id: newId("m"), title: newMs.trim(), done: false, due: null, weight: 1 }]); setNewMs(""); } };
  return (
    <form className="space-y-3" onSubmit={async (e) => {
      e.preventDefault();
      try {
        const patch = { title, area, description, targetDate: targetDate || null, status, projectIds, milestones };
        if (goal) await updateGoal(goal.id, patch); else await createGoal(patch);
        onClose();
      } catch { setError("Check the title and date."); }
    }}>
      <Field label="Goal"><Input required autoFocus value={title} onChange={(e) => setTitle(e.target.value)} /></Field>
      <div className="grid gap-3 sm:grid-cols-3">
        <Field label="Area"><Select value={area} onChange={(e) => setArea(e.target.value as Goal["area"])}>{GOAL_AREAS.map((a) => <option key={a} value={a}>{AREA_LABEL[a]}</option>)}</Select></Field>
        <Field label="Target date"><Input type="date" value={targetDate} onChange={(e) => setTargetDate(e.target.value)} /></Field>
        <Field label="Status"><Select value={status} onChange={(e) => setStatus(e.target.value as Goal["status"])}><option value="active">Active</option><option value="achieved">Achieved</option><option value="dropped">Dropped</option></Select></Field>
      </div>
      <Field label="Description"><Textarea rows={2} value={description} onChange={(e) => setDescription(e.target.value)} /></Field>
      <fieldset className="space-y-2 rounded-lg border border-line p-3">
        <legend className="px-1 text-xs font-medium text-muted">Milestones</legend>
        {milestones.map((m, i) => (
          <div key={m.id} className="flex items-center gap-2">
            <input type="checkbox" aria-label={`${m.title} done`} className="size-4 accent-[var(--accent)]" checked={m.done} onChange={(e) => setMilestones(milestones.map((x, j) => (j === i ? { ...x, done: e.target.checked } : x)))} />
            <span className="min-w-0 flex-1 truncate text-sm">{m.title}</span>
            <Input type="date" aria-label={`${m.title} due`} className="w-36" value={m.due ?? ""} onChange={(e) => setMilestones(milestones.map((x, j) => (j === i ? { ...x, due: e.target.value || null } : x)))} />
            <Button size="sm" variant="ghost" aria-label={`Remove ${m.title}`} onClick={() => setMilestones(milestones.filter((_, j) => j !== i))}>✕</Button>
          </div>
        ))}
        <div className="flex gap-2"><Input placeholder="Add a milestone" value={newMs} onChange={(e) => setNewMs(e.target.value)} onKeyDown={(e) => { if (e.key === "Enter") { e.preventDefault(); addMs(); } }} /><Button onClick={addMs}>Add</Button></div>
      </fieldset>
      <Field label="Linked projects" hint="Hold Ctrl/Cmd to select several."><select multiple value={projectIds} onChange={(e) => setProjectIds(Array.from(e.target.selectedOptions, (o) => o.value))} className="min-h-20 w-full rounded-lg border border-line bg-surface px-2 py-1 text-sm">{ws.projects.filter((p) => p.status !== "archived").map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}</select></Field>
      {error ? <p role="alert" className="text-sm text-danger">{error}</p> : null}
      <div className="flex justify-between">{goal ? <Button variant="danger" onClick={async () => { if (window.confirm("Delete this goal?")) { await deleteGoal(goal.id); onClose(); } }}>Delete</Button> : <span />}<div className="flex gap-2"><Button onClick={onClose}>Cancel</Button><Button type="submit" variant="primary">{goal ? "Save" : "Add goal"}</Button></div></div>
    </form>
  );
}

function DecisionModal({ open, decision, onClose }: { open: boolean; decision?: Decision; onClose: () => void }) {
  return <Modal open={open} onClose={onClose} title={decision?.id ? "Decision" : "New decision"}>{open ? <DecisionForm key={decision?.id ?? "new"} decision={decision} onClose={onClose} /> : null}</Modal>;
}

function DecisionForm({ decision, onClose }: { decision?: Decision; onClose: () => void }) {
  const ws = useWorkspace();
  const [title, setTitle] = useState(decision?.title ?? "");
  const [context, setContext] = useState(decision?.context ?? "");
  const [status, setStatus] = useState<Decision["status"]>(decision?.status ?? "open");
  const [dueBy, setDueBy] = useState(decision?.dueBy ?? "");
  const [outcome, setOutcome] = useState(decision?.outcome ?? "");
  const [url, setUrl] = useState(decision?.decisionLabUrl ?? "");
  const [projectId, setProjectId] = useState(decision?.projectId ?? "");
  const [goalId, setGoalId] = useState(decision?.goalId ?? "");
  const [error, setError] = useState<string | null>(null);
  const exists = Boolean(decision && ws.decisions.some((d) => d.id === decision.id));
  return (
    <form className="space-y-3" onSubmit={async (e) => {
      e.preventDefault();
      try {
        const patch = { title, context, status, dueBy: dueBy || null, outcome, decisionLabUrl: url.trim() || null, projectId: projectId || null, goalId: goalId || null };
        if (exists && decision) await updateDecision(decision.id, patch); else await createDecision(patch);
        onClose();
      } catch { setError("Check the title, date and DecisionLab link (must start with https://)."); }
    }}>
      <Field label="Decision"><Input required autoFocus value={title} onChange={(e) => setTitle(e.target.value)} /></Field>
      <Field label="Context"><Textarea rows={2} value={context} onChange={(e) => setContext(e.target.value)} /></Field>
      <div className="grid gap-3 sm:grid-cols-2">
        <Field label="Status"><Select value={status} onChange={(e) => setStatus(e.target.value as Decision["status"])}><option value="open">Open</option><option value="decided">Decided</option><option value="dropped">Dropped</option></Select></Field>
        <Field label="Decide by"><Input type="date" value={dueBy} onChange={(e) => setDueBy(e.target.value)} /></Field>
        <Field label="Project"><Select value={projectId} onChange={(e) => setProjectId(e.target.value)}><option value="">None</option>{ws.projects.map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}</Select></Field>
        <Field label="Goal"><Select value={goalId} onChange={(e) => setGoalId(e.target.value)}><option value="">None</option>{ws.goals.map((g) => <option key={g.id} value={g.id}>{g.title}</option>)}</Select></Field>
      </div>
      <Field label="DecisionLab link" hint="Optional. Link to the analysis in DecisionLab."><Input type="url" placeholder="https://…" value={url} onChange={(e) => setUrl(e.target.value)} /></Field>
      {status !== "open" ? <Field label="Outcome"><Textarea rows={2} value={outcome} onChange={(e) => setOutcome(e.target.value)} /></Field> : null}
      {error ? <p role="alert" className="text-sm text-danger">{error}</p> : null}
      <div className="flex justify-between">{exists && decision ? <Button variant="danger" onClick={async () => { if (window.confirm("Delete this decision?")) { await deleteDecision(decision.id); onClose(); } }}>Delete</Button> : <span />}<div className="flex gap-2"><Button onClick={onClose}>Cancel</Button><Button type="submit" variant="primary">Save</Button></div></div>
    </form>
  );
}
