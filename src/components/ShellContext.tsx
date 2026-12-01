"use client";

import { createContext, useContext } from "react";
import type { Task } from "@/domain/schemas";

export interface ShellActions {
  openPalette: () => void;
  openQuickAdd: () => void;
  /** Edit an existing task, or create one with defaults when `task` is omitted. */
  editTask: (task?: Task, defaults?: Partial<Task>) => void;
}

export const ShellContext = createContext<ShellActions | null>(null);

export function useShell(): ShellActions {
  const ctx = useContext(ShellContext);
  if (!ctx) throw new Error("useShell must be used inside <AppShell>");
  return ctx;
}
