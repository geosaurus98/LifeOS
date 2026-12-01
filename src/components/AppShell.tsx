"use client";

import clsx from "clsx";
import { Moon, Plus, Search, Sun } from "lucide-react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { useCallback, useEffect, useMemo, useState, useSyncExternalStore, type ReactNode } from "react";
import { clearDemoData, ensureInitialised, saveSettings } from "@/db/repo";
import type { Task } from "@/domain/schemas";
import { useHasDemo, useNow, useSettings } from "@/hooks/useData";
import { formatLongDay, nzDate, nzTime } from "@/lib/time";
import { CommandPalette } from "./CommandPalette";
import { MOBILE_NAV, NAV_ALL } from "./nav";
import { QuickAdd } from "./QuickAdd";
import { ShellContext, type ShellActions } from "./ShellContext";
import { TaskEditor } from "./TaskEditor";
import { Button, IconButton } from "./ui";

const SettingsIcon = NAV_ALL.find((n) => n.href === "/settings")!.icon;

function applyTheme(theme: "system" | "light" | "dark") {
  const dark = theme === "dark" || (theme === "system" && window.matchMedia("(prefers-color-scheme: dark)").matches);
  document.documentElement.classList.toggle("dark", dark);
  try {
    localStorage.setItem("lifeos-theme", theme);
  } catch {
    /* storage unavailable: theme still applies for this session */
  }
}

export function AppShell({ children }: { children: ReactNode }) {
  const pathname = usePathname();
  const now = useNow();
  const settings = useSettings();
  const hasDemo = useHasDemo();
  const [ready, setReady] = useState(false);
  const [paletteOpen, setPaletteOpen] = useState(false);
  const [quickAdd, setQuickAdd] = useState<{ open: boolean; text: string }>({ open: false, text: "" });
  const [editor, setEditor] = useState<{ open: boolean; task?: Task; defaults?: Partial<Task> }>({ open: false });
  const mounted = useSyncExternalStore(() => () => undefined, () => true, () => false);

  useEffect(() => {
    ensureInitialised().finally(() => setReady(true));
    if ("serviceWorker" in navigator && process.env.NODE_ENV === "production") {
      navigator.serviceWorker.register("/sw.js").catch(() => undefined);
    }
  }, []);

  useEffect(() => {
    applyTheme(settings.theme);
    if (settings.theme !== "system") return;
    const mq = window.matchMedia("(prefers-color-scheme: dark)");
    const on = () => applyTheme("system");
    mq.addEventListener("change", on);
    return () => mq.removeEventListener("change", on);
  }, [settings.theme]);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === "k") {
        e.preventDefault();
        setPaletteOpen((o) => !o);
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, []);

  const actions = useMemo<ShellActions>(
    () => ({
      openPalette: () => setPaletteOpen(true),
      openQuickAdd: () => setQuickAdd({ open: true, text: "" }),
      editTask: (task, defaults) => setEditor({ open: true, task, defaults }),
    }),
    [],
  );

  const toggleTheme = useCallback(() => {
    const isDark = document.documentElement.classList.contains("dark");
    void saveSettings({ theme: isDark ? "light" : "dark" });
  }, []);

  return (
    <ShellContext.Provider value={actions}>
      <div className="min-h-dvh md:grid md:grid-cols-[232px_1fr]">
        {/* Desktop sidebar */}
        <aside className="sticky top-0 hidden h-dvh flex-col border-r border-line bg-surface px-3 py-4 md:flex" aria-label="Primary">
          <Link href="/" className="mb-5 flex items-center gap-2 px-2 text-lg font-semibold tracking-tight">
            <span className="grid size-7 place-items-center rounded-lg bg-accent text-sm text-accent-fg">L</span>
            LifeOS
          </Link>
          <nav className="flex-1 space-y-5 overflow-y-auto">
            {(["core", "systems"] as const).map((g) => (
              <div key={g} className="space-y-0.5">
                {NAV_ALL.filter((n) => n.group === g).map((n) => (
                  <NavLink key={n.href} href={n.href} active={n.href === "/" ? pathname === "/" : pathname.startsWith(n.href)} icon={<n.icon className="size-4" aria-hidden />}>
                    {n.label}
                  </NavLink>
                ))}
              </div>
            ))}
          </nav>
          <div className="space-y-0.5 border-t border-line pt-3">
            <NavLink href="/settings" active={pathname.startsWith("/settings")} icon={<SettingsIcon className="size-4" aria-hidden />}>
              Settings
            </NavLink>
          </div>
        </aside>

        <div className="min-w-0 pb-20 md:pb-0">
          {/* Top bar */}
          <div className="sticky top-0 z-20 flex items-center gap-2 border-b border-line bg-bg/90 px-4 py-2 backdrop-blur md:px-6">
            <div className="min-w-0 flex-1 md:hidden">
              <span className="font-semibold">LifeOS</span>
            </div>
            <div className="hidden min-w-0 flex-1 md:block">
              <p className="truncate text-sm font-medium" suppressHydrationWarning>
                {mounted ? (
                  <>
                    {formatLongDay(nzDate(now))} <span className="text-muted">· {nzTime(now)} NZ</span>
                  </>
                ) : (
                  " "
                )}
              </p>
            </div>
            <button
              onClick={actions.openPalette}
              className="hidden min-h-9 items-center gap-2 rounded-lg border border-line bg-surface px-3 text-sm text-muted hover:text-fg sm:inline-flex"
              aria-label="Search and commands (Ctrl+K)"
            >
              <Search className="size-4" aria-hidden /> Search
              <kbd className="rounded border border-line px-1 text-[10px]">Ctrl K</kbd>
            </button>
            <IconButton label="Search" className="sm:hidden" onClick={actions.openPalette}>
              <Search className="size-5" />
            </IconButton>
            <Button variant="primary" onClick={actions.openQuickAdd} aria-label="Quick add task">
              <Plus className="size-4" aria-hidden /> <span className="hidden sm:inline">Add task</span>
            </Button>
            <IconButton label="Toggle light and dark theme" onClick={toggleTheme}>
              <Sun className="hidden size-5 dark:block" />
              <Moon className="size-5 dark:hidden" />
            </IconButton>
          </div>

          {hasDemo ? (
            <div role="status" className="flex flex-wrap items-center justify-between gap-2 border-b border-line bg-demo-soft px-4 py-2 text-xs text-demo md:px-6">
              <span>
                <strong>Demonstration data.</strong> Records marked “Demo” are sample content, not your real information and not live from any service.
              </span>
              <button
                className="font-medium underline"
                onClick={async () => {
                  if (window.confirm("Remove all demonstration data? Your own data is not affected.")) await clearDemoData();
                }}
              >
                Remove demo data
              </button>
            </div>
          ) : null}

          <main id="main" className="mx-auto w-full max-w-[1400px] px-4 py-5 md:px-6">
            {ready ? children : <p className="py-10 text-center text-sm text-muted">Loading your workspace…</p>}
          </main>
        </div>

        {/* Mobile bottom navigation */}
        <nav className="safe-bottom fixed inset-x-0 bottom-0 z-30 grid grid-cols-5 border-t border-line bg-surface md:hidden" aria-label="Primary">
          {MOBILE_NAV.map((n) => {
            const active = n.href === "/" ? pathname === "/" : pathname.startsWith(n.href) || (n.href === "/more" && !MOBILE_NAV.some((m) => m.href !== "/more" && m.href !== "/" && pathname.startsWith(m.href)) && pathname !== "/");
            return (
              <Link key={n.href} href={n.href} aria-current={active ? "page" : undefined} className={clsx("flex min-h-14 flex-col items-center justify-center gap-0.5 text-[11px] font-medium", active ? "text-accent" : "text-muted")}>
                <n.icon className="size-5" aria-hidden />
                {n.label}
              </Link>
            );
          })}
        </nav>
      </div>

      <CommandPalette open={paletteOpen} onClose={() => setPaletteOpen(false)} onQuickAdd={(text) => setQuickAdd({ open: true, text })} />
      <QuickAdd open={quickAdd.open} initial={quickAdd.text} onClose={() => setQuickAdd({ open: false, text: "" })} />
      <TaskEditor open={editor.open} task={editor.task} defaults={editor.defaults} onClose={() => setEditor({ open: false })} />
    </ShellContext.Provider>
  );
}

function NavLink({ href, active, icon, children }: { href: string; active: boolean; icon: ReactNode; children: ReactNode }) {
  return (
    <Link href={href} aria-current={active ? "page" : undefined} className={clsx("flex min-h-9 items-center gap-2.5 rounded-lg px-2.5 text-sm font-medium transition-colors", active ? "bg-accent-soft text-accent" : "text-muted hover:bg-surface2 hover:text-fg")}>
      {icon}
      {children}
    </Link>
  );
}
