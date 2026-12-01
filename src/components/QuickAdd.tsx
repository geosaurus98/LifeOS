"use client";

import { useState } from "react";
import { createTask } from "@/db/repo";
import { parseQuickAdd } from "@/engine/quickadd";
import { nzDate } from "@/lib/time";
import { formatDay } from "@/lib/time";
import { Badge, Button, Input, Modal } from "./ui";

export function QuickAdd({ open, onClose, initial = "" }: { open: boolean; onClose: () => void; initial?: string }) {
  return (
    <Modal open={open} onClose={onClose} title="Quick add task">
      {open ? <QuickAddForm key={initial} initial={initial} onClose={onClose} /> : null}
    </Modal>
  );
}

function QuickAddForm({ initial, onClose }: { initial: string; onClose: () => void }) {
  const [text, setText] = useState(initial);
  const [error, setError] = useState<string | null>(null);
  const parsed = parseQuickAdd(text, nzDate());

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    if (!parsed.title) {
      setError("Type what needs doing.");
      return;
    }
    try {
      await createTask({
        title: parsed.title,
        due: parsed.due,
        importance: parsed.importance ?? 2,
        context: parsed.context,
        estimateMin: parsed.estimateMin,
        status: parsed.due ? "todo" : "inbox",
      });
      onClose();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not add the task.");
    }
  }

  return (
    <form onSubmit={submit} className="space-y-3">
      <Input autoFocus value={text} onChange={(e) => setText(e.target.value)} placeholder="Book flights fri #travel !3 ~45m" aria-label="Task" />
      <div className="flex min-h-6 flex-wrap items-center gap-1.5 text-xs text-muted">
        {parsed.due ? <Badge tone="accent">Due {formatDay(parsed.due)}</Badge> : null}
        {parsed.context ? <Badge>#{parsed.context}</Badge> : null}
        {parsed.importance ? <Badge tone="warn">Importance {parsed.importance}</Badge> : null}
        {parsed.estimateMin ? <Badge>{parsed.estimateMin} min</Badge> : null}
        {!parsed.due && !parsed.context && !parsed.importance && !parsed.estimateMin ? <span>Goes to your inbox. Try: today, tomorrow, fri, #work, !3, ~30m</span> : null}
      </div>
      {error ? <p role="alert" className="text-sm text-danger">{error}</p> : null}
      <div className="flex justify-end gap-2">
        <Button onClick={onClose}>Cancel</Button>
        <Button type="submit" variant="primary">
          Add
        </Button>
      </div>
    </form>
  );
}
