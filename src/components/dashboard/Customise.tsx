"use client";

import { ArrowDown, ArrowUp } from "lucide-react";
import type { DashboardConfig } from "@/domain/schemas";
import { CARD_META, defaultDashboard, moveCard, updateCard } from "@/engine/dashboard";
import { saveDashboard } from "@/db/repo";
import { Button, IconButton, Modal, Select } from "../ui";

export function CustomiseDashboard({ open, onClose, config }: { open: boolean; onClose: () => void; config: DashboardConfig }) {
  const save = (next: DashboardConfig) => void saveDashboard(next);
  return (
    <Modal open={open} onClose={onClose} title="Customise dashboard" wide>
      <p className="mb-3 text-sm text-muted">Show, hide, reorder and resize cards. “Focus” marks the cards shown in focused mode.</p>
      <ul className="divide-y divide-line rounded-lg border border-line">
        {config.cards.map((c, i) => (
          <li key={c.id} className="flex flex-wrap items-center gap-x-3 gap-y-2 px-3 py-2">
            <label className="flex min-w-0 flex-1 basis-48 items-center gap-2">
              <input type="checkbox" className="size-4 accent-[var(--accent)]" checked={c.visible} onChange={(e) => save(updateCard(config, c.id, { visible: e.target.checked }))} />
              <span className="min-w-0">
                <span className="block truncate text-sm font-medium">{CARD_META[c.id].title}</span>
                <span className="block truncate text-xs text-muted">{CARD_META[c.id].description}</span>
              </span>
            </label>
            <Select aria-label={`${CARD_META[c.id].title} size`} className="w-24" value={c.size} onChange={(e) => save(updateCard(config, c.id, { size: e.target.value as "sm" | "md" | "lg" }))}>
              <option value="sm">Small</option>
              <option value="md">Medium</option>
              <option value="lg">Wide</option>
            </Select>
            <label className="flex items-center gap-1.5 text-xs text-muted">
              <input type="checkbox" className="size-4 accent-[var(--accent)]" checked={c.focus} onChange={(e) => save(updateCard(config, c.id, { focus: e.target.checked }))} />
              Focus
            </label>
            <span className="flex">
              <IconButton label={`Move ${CARD_META[c.id].title} up`} disabled={i === 0} onClick={() => save(moveCard(config, c.id, -1))}>
                <ArrowUp className="size-4" />
              </IconButton>
              <IconButton label={`Move ${CARD_META[c.id].title} down`} disabled={i === config.cards.length - 1} onClick={() => save(moveCard(config, c.id, 1))}>
                <ArrowDown className="size-4" />
              </IconButton>
            </span>
          </li>
        ))}
      </ul>
      <div className="mt-3 flex justify-between">
        <Button variant="ghost" onClick={() => save(defaultDashboard())}>
          Reset to defaults
        </Button>
        <Button variant="primary" onClick={onClose}>
          Done
        </Button>
      </div>
    </Modal>
  );
}
