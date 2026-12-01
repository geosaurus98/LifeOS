"use client";

import Link from "next/link";
import { NAV_ALL, MOBILE_NAV } from "@/components/nav";
import { PageHeader } from "@/components/ui";
import { useShell } from "@/components/ShellContext";

export default function MorePage() {
  const shell = useShell();
  const main = new Set(MOBILE_NAV.map((m) => m.href));
  const items = NAV_ALL.filter((n) => !main.has(n.href));
  return (
    <>
      <PageHeader title="More" subtitle="Everything else in LifeOS." />
      <button onClick={shell.openPalette} className="mb-4 flex min-h-12 w-full items-center rounded-xl border border-line bg-surface px-4 text-left text-sm text-muted">Search projects, tasks, apps and more…</button>
      <ul className="grid gap-3 sm:grid-cols-2">
        {items.map((n) => (
          <li key={n.href}>
            <Link href={n.href} className="flex min-h-16 items-center gap-3 rounded-xl border border-line bg-surface px-4 py-3 hover:border-accent">
              <span className="grid size-10 place-items-center rounded-lg bg-accent-soft text-accent"><n.icon className="size-5" aria-hidden /></span>
              <span><span className="block text-sm font-semibold">{n.label}</span><span className="block text-xs text-muted">{n.description}</span></span>
            </Link>
          </li>
        ))}
      </ul>
    </>
  );
}
