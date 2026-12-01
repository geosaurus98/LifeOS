"use client";

import { Search } from "lucide-react";
import { useRouter } from "next/navigation";
import { useEffect, useMemo, useRef, useState } from "react";
import { useLiveQuery } from "dexie-react-hooks";
import { getDb } from "@/db/database";
import { recordAppOpened } from "@/db/repo";
import { searchEntries, type SearchEntry } from "@/engine/search";
import { useApps, useDecisions, useGoals, useProjects, useTasks } from "@/hooks/useData";
import { NAV_ALL } from "./nav";
import { useShell } from "./ShellContext";
import { Badge, Modal } from "./ui";
import { safeHref } from "@/lib/links";
import { z } from "zod";
import { calendarEventSchema, mailItemSchema, notionItemSchema, repoSummarySchema } from "@/domain/schemas";
import { nzDate, formatDay } from "@/lib/time";

export function CommandPalette({ open, onClose, onQuickAdd }: { open: boolean; onClose: () => void; onQuickAdd: (text: string) => void }) {
  return (
    <Modal open={open} onClose={onClose} title="Search and commands">
      {open ? <PaletteBody onClose={onClose} onQuickAdd={onQuickAdd} /> : null}
    </Modal>
  );
}

const KIND_LABEL: Record<SearchEntry["kind"], string> = { page: "Go to", app: "App", project: "Project", task: "Task", goal: "Goal", decision: "Decision", repo: "Repo", event: "Event", mail: "Email", notion: "Notion" };

function useSearchEntries(): SearchEntry[] {
  const tasks = useTasks();
  const projects = useProjects();
  const goals = useGoals();
  const decisions = useDecisions();
  const apps = useApps();
  const external = useLiveQuery(() => getDb().external.toArray(), []);

  return useMemo(() => {
    const e: SearchEntry[] = NAV_ALL.map((n) => ({ id: `page:${n.href}`, kind: "page", title: n.label, subtitle: n.description, href: n.href, keywords: n.keywords }));
    for (const a of apps) e.push({ id: `app:${a.id}`, kind: "app", title: a.name, subtitle: a.description, href: a.url || (a.repo ? `https://github.com/${a.repo}` : "/apps"), external: Boolean(a.url || a.repo), keywords: `${a.category} ${a.repo ?? ""}` });
    for (const p of projects) e.push({ id: `project:${p.id}`, kind: "project", title: p.name, subtitle: `${p.category} · ${p.status}`, href: `/projects#${p.id}`, demo: p.origin === "demo" });
    for (const t of tasks.filter((x) => x.status !== "done" && x.status !== "cancelled")) e.push({ id: `task:${t.id}`, kind: "task", title: t.title, subtitle: t.due ? `Due ${formatDay(t.due)}` : "No due date", href: `task:${t.id}`, demo: t.origin === "demo", keywords: t.notes });
    for (const g of goals) e.push({ id: `goal:${g.id}`, kind: "goal", title: g.title, subtitle: g.area, href: "/goals", demo: g.origin === "demo" });
    for (const d of decisions.filter((x) => x.status === "open")) e.push({ id: `decision:${d.id}`, kind: "decision", title: d.title, subtitle: "Open decision", href: "/goals#decisions", demo: d.origin === "demo" });
    for (const c of external ?? []) {
      const demo = c.provenance.source === "demo";
      if (c.id === "github") for (const r of z.array(repoSummarySchema).catch([]).parse(c.items)) e.push({ id: `repo:${r.fullName}`, kind: "repo", title: r.fullName, subtitle: r.description ?? undefined, href: r.htmlUrl, external: true, demo, keywords: `${r.language ?? ""} ${r.topics.join(" ")}` });
      if (c.id === "calendar") for (const ev of z.array(calendarEventSchema).catch([]).parse(c.items)) e.push({ id: `event:${ev.id}`, kind: "event", title: ev.title, subtitle: formatDay(nzDate(ev.start)), href: ev.htmlLink ?? "/calendar", external: Boolean(ev.htmlLink), demo });
      if (c.id === "gmail") for (const m of z.array(mailItemSchema).catch([]).parse(c.items)) e.push({ id: `mail:${m.id}`, kind: "mail", title: m.subject, subtitle: m.from, href: m.webUrl, external: true, demo });
      if (c.id === "notion") for (const n of z.array(notionItemSchema).catch([]).parse(c.items)) e.push({ id: `notion:${n.id}`, kind: "notion", title: n.title, subtitle: n.status ?? "Page", href: n.url, external: true, demo });
    }
    return e;
  }, [tasks, projects, goals, decisions, apps, external]);
}

function PaletteBody({ onClose, onQuickAdd }: { onClose: () => void; onQuickAdd: (text: string) => void }) {
  const router = useRouter();
  const shell = useShell();
  const tasks = useTasks();
  const entries = useSearchEntries();
  const [query, setQuery] = useState("");
  const [active, setActive] = useState(0);
  const listRef = useRef<HTMLUListElement>(null);

  const results = useMemo(() => {
    const found = query.trim() ? searchEntries(entries, query, 25) : entries.filter((e) => e.kind === "page").slice(0, 12);
    return found;
  }, [entries, query]);

  const showAdd = query.trim().length > 0;
  const total = results.length + (showAdd ? 1 : 0);

  useEffect(() => {
    listRef.current?.querySelector(`[data-index="${active}"]`)?.scrollIntoView({ block: "nearest" });
  }, [active]);

  async function choose(index: number) {
    if (showAdd && index === 0) {
      onClose();
      onQuickAdd(query.trim());
      return;
    }
    const entry = results[index - (showAdd ? 1 : 0)];
    if (!entry) return;
    onClose();
    if (entry.href.startsWith("task:")) {
      const t = tasks.find((x) => x.id === entry.href.slice(5));
      if (t) shell.editTask(t);
      return;
    }
    if (entry.kind === "app") await recordAppOpened(entry.id.slice(4));
    if (entry.external) {
      const href = safeHref(entry.href);
      if (href) window.open(href, "_blank", "noopener,noreferrer");
    } else {
      router.push(entry.href);
    }
  }

  function onKeyDown(e: React.KeyboardEvent) {
    if (e.key === "ArrowDown") {
      e.preventDefault();
      setActive((a) => (total ? (a + 1) % total : 0));
    } else if (e.key === "ArrowUp") {
      e.preventDefault();
      setActive((a) => (total ? (a - 1 + total) % total : 0));
    } else if (e.key === "Enter") {
      e.preventDefault();
      void choose(active);
    }
  }

  return (
    <div onKeyDown={onKeyDown}>
      <div className="relative">
        <Search className="pointer-events-none absolute top-1/2 left-3 size-4 -translate-y-1/2 text-muted" aria-hidden />
        <input
          autoFocus
          role="combobox"
          aria-expanded
          aria-controls="palette-list"
          aria-activedescendant={`palette-opt-${active}`}
          aria-label="Search projects, tasks, apps and more"
          value={query}
          onChange={(e) => { setQuery(e.target.value); setActive(0); }}
          placeholder="Search, or type a task to add it…"
          className="min-h-11 w-full rounded-lg border border-line bg-surface pr-3 pl-9 text-base focus:border-accent"
        />
      </div>
      <ul id="palette-list" role="listbox" ref={listRef} className="mt-3 max-h-[55dvh] space-y-0.5 overflow-y-auto">
        {showAdd ? (
          <li
            id="palette-opt-0"
            data-index={0}
            role="option"
            aria-selected={active === 0}
            onMouseEnter={() => setActive(0)}
            onClick={() => void choose(0)}
            className={`flex cursor-pointer items-center justify-between rounded-lg px-3 py-2.5 ${active === 0 ? "bg-accent-soft" : ""}`}
          >
            <span className="truncate">
              Add task: <strong>{query.trim()}</strong>
            </span>
            <Badge tone="accent">Enter</Badge>
          </li>
        ) : null}
        {results.map((r, i) => {
          const idx = i + (showAdd ? 1 : 0);
          return (
            <li
              key={r.id}
              id={`palette-opt-${idx}`}
              data-index={idx}
              role="option"
              aria-selected={active === idx}
              onMouseEnter={() => setActive(idx)}
              onClick={() => void choose(idx)}
              className={`flex cursor-pointer items-center justify-between gap-3 rounded-lg px-3 py-2.5 ${active === idx ? "bg-accent-soft" : ""}`}
            >
              <span className="min-w-0">
                <span className="block truncate font-medium">{r.title}</span>
                {r.subtitle ? <span className="block truncate text-xs text-muted">{r.subtitle}</span> : null}
              </span>
              <span className="flex shrink-0 items-center gap-1.5">
                {r.demo ? <Badge tone="demo">Demo</Badge> : null}
                <Badge>{KIND_LABEL[r.kind]}</Badge>
              </span>
            </li>
          );
        })}
        {!showAdd && results.length === 0 ? <li className="px-3 py-6 text-center text-sm text-muted">Nothing found.</li> : null}
        {showAdd && results.length === 0 ? <li className="px-3 py-3 text-center text-xs text-muted">No matches. Press Enter to add it as a task.</li> : null}
      </ul>
      <p className="mt-3 text-[11px] text-muted">↑↓ to move · Enter to open · Esc to close. Searches your data and cached external information only.</p>
    </div>
  );
}
