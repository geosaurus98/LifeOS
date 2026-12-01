"use client";

import { GitBranch, Pencil, Plus, Star } from "lucide-react";
import { useMemo, useState } from "react";
import { Badge, Button, Card, EmptyState, Field, Input, Modal, OriginBadge, PageHeader, Segmented, Textarea } from "@/components/ui";
import { createApp, deleteApp, recordAppOpened, updateApp } from "@/db/repo";
import type { AppLink } from "@/domain/schemas";
import { useApps } from "@/hooks/useData";
import { safeHref } from "@/lib/links";

type Layout = "grid" | "list";

function useLayout(): [Layout, (l: Layout) => void] {
  // Pages render only after the shell mounts on the client, so reading storage here is safe.
  const [layout, setLayout] = useState<Layout>(() => {
    try {
      const v = localStorage.getItem("lifeos-apps-layout");
      if (v === "grid" || v === "list") return v;
    } catch { /* optional convenience */ }
    return "grid";
  });
  return [layout, (l) => {
    setLayout(l);
    try { localStorage.setItem("lifeos-apps-layout", l); } catch { /* ignore */ }
  }];
}

function launchHref(a: AppLink): string | null {
  return safeHref(a.url) ?? (a.repo ? `https://github.com/${a.repo}` : null);
}

function Tile({ app, layout, onEdit }: { app: AppLink; layout: Layout; onEdit: () => void }) {
  const href = launchHref(app);
  const open = () => void recordAppOpened(app.id);
  return (
    <div className={`group relative rounded-xl border border-line bg-surface transition-colors hover:border-accent ${layout === "grid" ? "p-3" : "flex items-center gap-3 px-3 py-2"}`}>
      <a href={href ?? undefined} onClick={href ? open : (e) => { e.preventDefault(); onEdit(); }} {...(href ? { target: "_blank", rel: "noopener noreferrer" } : {})}
        className={layout === "grid" ? "block" : "flex min-w-0 flex-1 items-center gap-3"} aria-label={`Open ${app.name}${app.url ? "" : app.repo ? " repository" : " (no URL set)"}`}>
        <span className={layout === "grid" ? "mb-2 flex items-center gap-2" : "contents"}>
          <span className="grid size-10 shrink-0 place-items-center rounded-lg bg-surface2 text-xl" aria-hidden>{app.icon}</span>
          {layout === "grid" ? <span className="min-w-0"><span className="block truncate text-sm font-semibold">{app.name}</span><span className="block truncate text-[11px] text-muted">{app.category}</span></span> : null}
        </span>
        {layout === "grid" ? (
          <span className="line-clamp-2 block min-h-8 text-xs text-muted">{app.description || " "}</span>
        ) : (
          <span className="min-w-0 flex-1"><span className="block truncate text-sm font-semibold">{app.name}</span><span className="block truncate text-xs text-muted">{app.description || app.category}</span></span>
        )}
      </a>
      <div className={`flex items-center gap-1 ${layout === "grid" ? "mt-2 flex-wrap" : "shrink-0"}`}>
        {!app.url ? <Badge tone="warn">{app.repo ? "Repo only" : "No URL"}</Badge> : null}
        <OriginBadge origin={app.origin} />
        {app.integration ? <Badge title={app.integration}>Integration</Badge> : null}
        <span className="ml-auto flex">
          {app.repo ? <a className="grid size-8 place-items-center rounded-lg text-muted hover:bg-surface2 hover:text-fg" href={`https://github.com/${app.repo}`} target="_blank" rel="noopener noreferrer" aria-label={`${app.name} on GitHub`}><GitBranch className="size-4" /></a> : null}
          <button className="grid size-8 place-items-center rounded-lg text-muted hover:bg-surface2 hover:text-fg" aria-label={app.favourite ? `Remove ${app.name} from favourites` : `Add ${app.name} to favourites`} aria-pressed={app.favourite} onClick={() => updateApp(app.id, { favourite: !app.favourite })}>
            <Star className={`size-4 ${app.favourite ? "fill-current text-warn" : ""}`} />
          </button>
          <button className="grid size-8 place-items-center rounded-lg text-muted hover:bg-surface2 hover:text-fg" aria-label={`Edit ${app.name}`} onClick={onEdit}><Pencil className="size-4" /></button>
        </span>
      </div>
    </div>
  );
}

export default function AppsPage() {
  const apps = useApps();
  const [q, setQ] = useState("");
  const [category, setCategory] = useState("all");
  const [layout, setLayout] = useLayout();
  const [edit, setEdit] = useState<{ open: boolean; app?: AppLink }>({ open: false });

  const categories = useMemo(() => ["all", ...Array.from(new Set(apps.map((a) => a.category))).sort()], [apps]);
  const filtered = apps.filter((a) => (category === "all" || a.category === category) && (!q || `${a.name} ${a.description} ${a.category} ${a.repo ?? ""}`.toLowerCase().includes(q.toLowerCase())));
  const favourites = filtered.filter((a) => a.favourite);
  const recent = [...apps].filter((a) => a.lastOpenedAt).sort((a, b) => (b.lastOpenedAt ?? "").localeCompare(a.lastOpenedAt ?? "")).slice(0, 4);
  const byCategory = new Map<string, AppLink[]>();
  for (const a of filtered) byCategory.set(a.category, [...(byCategory.get(a.category) ?? []), a]);

  const grid = layout === "grid" ? "grid grid-cols-2 gap-3 md:grid-cols-3 xl:grid-cols-4 2xl:grid-cols-5" : "space-y-2";
  return (
    <>
      <PageHeader title="Apps" subtitle="Everything you use, one tap away." actions={<>
        <Segmented label="Layout" value={layout} onChange={setLayout} options={[{ value: "grid", label: "Grid" }, { value: "list", label: "List" }]} />
        <Button variant="primary" onClick={() => setEdit({ open: true })}><Plus className="size-4" aria-hidden /> Add app</Button>
      </>} />
      <div className="mb-4 grid gap-3 sm:grid-cols-[1fr_auto]">
        <Input type="search" aria-label="Search apps" placeholder="Search apps…" value={q} onChange={(e) => setQ(e.target.value)} />
        <div className="flex flex-wrap gap-1.5" role="group" aria-label="Filter by category">
          {categories.map((c) => <button key={c} aria-pressed={category === c} onClick={() => setCategory(c)} className={`min-h-10 rounded-full border px-3 text-xs capitalize ${category === c ? "border-accent bg-accent-soft text-accent" : "border-line text-muted"}`}>{c}</button>)}
        </div>
      </div>

      {apps.length === 0 ? <Card><EmptyState title="No apps yet" action={<Button variant="primary" onClick={() => setEdit({ open: true })}>Add your first app</Button>}>Add any web app with a URL. No code changes needed.</EmptyState></Card> : (
        <div className="space-y-6">
          {!q && category === "all" && recent.length > 0 ? <section aria-label="Recently opened"><h2 className="mb-2 text-sm font-semibold">Recently opened</h2><div className={grid}>{recent.map((a) => <Tile key={a.id} app={a} layout={layout} onEdit={() => setEdit({ open: true, app: a })} />)}</div></section> : null}
          {favourites.length > 0 ? <section aria-label="Favourites"><h2 className="mb-2 text-sm font-semibold">Favourites</h2><div className={grid}>{favourites.map((a) => <Tile key={a.id} app={a} layout={layout} onEdit={() => setEdit({ open: true, app: a })} />)}</div></section> : null}
          {[...byCategory.entries()].map(([cat, list]) => <section key={cat} aria-label={cat}><h2 className="mb-2 text-sm font-semibold">{cat}</h2><div className={grid}>{list.map((a) => <Tile key={a.id} app={a} layout={layout} onEdit={() => setEdit({ open: true, app: a })} />)}</div></section>)}
          {filtered.length === 0 ? <p className="py-10 text-center text-sm text-muted">No apps match.</p> : null}
        </div>
      )}
      <AppModal open={edit.open} app={edit.app} onClose={() => setEdit({ open: false })} />
    </>
  );
}

function AppModal({ open, app, onClose }: { open: boolean; app?: AppLink; onClose: () => void }) {
  return <Modal open={open} onClose={onClose} title={app ? `Edit ${app.name}` : "Add app"}>{open ? <AppForm key={app?.id ?? "new"} app={app} onClose={onClose} /> : null}</Modal>;
}

function AppForm({ app, onClose }: { app?: AppLink; onClose: () => void }) {
  const [name, setName] = useState(app?.name ?? "");
  const [url, setUrl] = useState(app?.url ?? "");
  const [icon, setIcon] = useState(app?.icon ?? "🔗");
  const [category, setCategory] = useState(app?.category ?? "General");
  const [description, setDescription] = useState(app?.description ?? "");
  const [repo, setRepo] = useState(app?.repo ?? "");
  const [integration, setIntegration] = useState(app?.integration ?? "");
  const [favourite, setFavourite] = useState(app?.favourite ?? false);
  const [error, setError] = useState<string | null>(null);
  return (
    <form className="space-y-3" onSubmit={async (e) => {
      e.preventDefault();
      try {
        const patch = { name, url: url.trim(), icon: icon.trim() || "🔗", category: category.trim() || "General", description, repo: repo.trim().replace(/^https?:\/\/github\.com\//, "") || null, integration, favourite };
        if (app) await updateApp(app.id, patch); else await createApp(patch);
        onClose();
      } catch { setError("Check the name, the URL (https://…) and the repository (owner/name)."); }
    }}>
      <div className="grid grid-cols-[4.5rem_1fr] gap-3">
        <Field label="Icon"><Input value={icon} maxLength={8} onChange={(e) => setIcon(e.target.value)} className="text-center text-lg" /></Field>
        <Field label="Name"><Input required autoFocus value={name} onChange={(e) => setName(e.target.value)} /></Field>
      </div>
      <Field label="Launch URL" hint="Leave blank if the app only runs locally."><Input type="url" placeholder="https://…" value={url} onChange={(e) => setUrl(e.target.value)} /></Field>
      <div className="grid gap-3 sm:grid-cols-2">
        <Field label="Category"><Input value={category} onChange={(e) => setCategory(e.target.value)} /></Field>
        <Field label="GitHub repository"><Input placeholder="owner/name" value={repo} onChange={(e) => setRepo(e.target.value)} /></Field>
      </div>
      <Field label="Description"><Textarea rows={2} value={description} onChange={(e) => setDescription(e.target.value)} /></Field>
      <Field label="Integration status" hint="Free text: how this app shares data with LifeOS."><Input value={integration} onChange={(e) => setIntegration(e.target.value)} /></Field>
      <label className="flex items-center gap-2 text-sm"><input type="checkbox" className="size-4 accent-[var(--accent)]" checked={favourite} onChange={(e) => setFavourite(e.target.checked)} /> Favourite</label>
      {error ? <p role="alert" className="text-sm text-danger">{error}</p> : null}
      <div className="flex justify-between">{app ? <Button variant="danger" onClick={async () => { if (window.confirm(`Remove ${app.name} from the launcher?`)) { await deleteApp(app.id); onClose(); } }}>Remove</Button> : <span />}<div className="flex gap-2"><Button onClick={onClose}>Cancel</Button><Button type="submit" variant="primary">{app ? "Save" : "Add app"}</Button></div></div>
    </form>
  );
}
