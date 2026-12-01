"use client";

import { useState } from "react";
import { saveSettings } from "@/db/repo";
import { notionMappingSchema, type NotionMapping } from "@/domain/schemas";
import { newId } from "@/lib/id";
import { useSettings } from "@/hooks/useData";
import { Button, Card, CardHeader, Field, Input, Select } from "./ui";

/** Configurable Notion database → LifeOS mapping. LifeOS never assumes a workspace structure. */
export function MappingsEditor() {
  const settings = useSettings();
  const [draft, setDraft] = useState({ label: "", databaseId: "", kind: "tasks" as NotionMapping["kind"], titleProperty: "Name", statusProperty: "Status", dueProperty: "Due", doneValues: "Done, Complete" });
  const [error, setError] = useState<string | null>(null);

  async function add(e: React.FormEvent) {
    e.preventDefault();
    const databaseId = draft.databaseId.trim().replace(/^https?:\/\/(www\.)?notion\.so\/([^?]*-)?/, "").replace(/\?.*$/, "");
    const parsed = notionMappingSchema.safeParse({
      id: newId("nm"), label: draft.label.trim() || "Notion database", databaseId, kind: draft.kind,
      titleProperty: draft.titleProperty.trim(), statusProperty: draft.statusProperty.trim() || null, dueProperty: draft.dueProperty.trim() || null,
      doneValues: draft.doneValues.split(",").map((s) => s.trim()).filter(Boolean),
    });
    if (!parsed.success) { setError("Enter a database ID (or its URL) and the title property name."); return; }
    setError(null);
    await saveSettings({ notionMappings: [...settings.notionMappings, parsed.data] });
    setDraft({ ...draft, label: "", databaseId: "" });
  }

  return (
    <Card>
      <CardHeader title="Database mappings" hint="Tell LifeOS which database holds what, and which properties to read. Read-only." />
      {settings.notionMappings.length > 0 ? (
        <ul className="divide-y divide-line/60 px-4 pb-2">
          {settings.notionMappings.map((m) => (
            <li key={m.id} className="flex items-center justify-between gap-2 py-2 text-sm">
              <span className="min-w-0"><span className="block truncate font-medium">{m.label} <span className="font-normal text-muted">· {m.kind}</span></span><span className="block truncate text-xs text-muted">title “{m.titleProperty}”{m.statusProperty ? `, status “${m.statusProperty}”` : ""}{m.dueProperty ? `, due “${m.dueProperty}”` : ""}</span></span>
              <Button size="sm" variant="danger" onClick={() => saveSettings({ notionMappings: settings.notionMappings.filter((x) => x.id !== m.id) })}>Remove</Button>
            </li>
          ))}
        </ul>
      ) : null}
      <form onSubmit={add} className="grid gap-3 border-t border-line p-4 sm:grid-cols-2">
        <Field label="Label"><Input value={draft.label} onChange={(e) => setDraft({ ...draft, label: e.target.value })} placeholder="Tasks" /></Field>
        <Field label="Treat items as"><Select value={draft.kind} onChange={(e) => setDraft({ ...draft, kind: e.target.value as NotionMapping["kind"] })}><option value="tasks">Tasks</option><option value="decisions">Decisions</option><option value="projects">Projects</option></Select></Field>
        <Field label="Database ID or URL" className="sm:col-span-2" hint="Share the database with your integration in Notion first."><Input value={draft.databaseId} onChange={(e) => setDraft({ ...draft, databaseId: e.target.value })} /></Field>
        <Field label="Title property"><Input value={draft.titleProperty} onChange={(e) => setDraft({ ...draft, titleProperty: e.target.value })} /></Field>
        <Field label="Status property" hint="Status, select or checkbox. Optional."><Input value={draft.statusProperty} onChange={(e) => setDraft({ ...draft, statusProperty: e.target.value })} /></Field>
        <Field label="Due-date property" hint="Optional."><Input value={draft.dueProperty} onChange={(e) => setDraft({ ...draft, dueProperty: e.target.value })} /></Field>
        <Field label="Status values meaning “done”" hint="Comma separated."><Input value={draft.doneValues} onChange={(e) => setDraft({ ...draft, doneValues: e.target.value })} /></Field>
        {error ? <p role="alert" className="text-sm text-danger sm:col-span-2">{error}</p> : null}
        <div className="sm:col-span-2"><Button type="submit" variant="primary">Add mapping</Button></div>
      </form>
    </Card>
  );
}
