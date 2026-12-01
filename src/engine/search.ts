export type SearchKind = "task" | "project" | "goal" | "decision" | "app" | "repo" | "event" | "mail" | "notion" | "page";

export interface SearchEntry {
  id: string;
  kind: SearchKind;
  title: string;
  subtitle?: string;
  /** Internal route or external URL. */
  href: string;
  external?: boolean;
  keywords?: string;
  /** Marks cached external data so the UI can label demonstration content. */
  demo?: boolean;
}

const KIND_BOOST: Record<SearchKind, number> = { page: 6, app: 5, project: 4, task: 3, goal: 3, decision: 3, repo: 2, event: 2, notion: 1, mail: 1 };

function score(entry: SearchEntry, tokens: string[]): number {
  const title = entry.title.toLowerCase();
  const hay = `${title} ${(entry.subtitle ?? "").toLowerCase()} ${(entry.keywords ?? "").toLowerCase()}`;
  let total = 0;
  for (const t of tokens) {
    if (!hay.includes(t)) return 0;
    if (title === t) total += 12;
    else if (title.startsWith(t)) total += 8;
    else if (title.split(/[\s\-_/]+/).some((w) => w.startsWith(t))) total += 5;
    else if (title.includes(t)) total += 3;
    else total += 1;
  }
  return total + KIND_BOOST[entry.kind] / 10;
}

export function searchEntries(entries: readonly SearchEntry[], query: string, limit = 30): SearchEntry[] {
  const tokens = query.toLowerCase().split(/\s+/).filter(Boolean);
  if (tokens.length === 0) return [];
  return entries
    .map((e) => ({ e, s: score(e, tokens) }))
    .filter((x) => x.s > 0)
    .sort((a, b) => b.s - a.s || a.e.title.localeCompare(b.e.title))
    .slice(0, limit)
    .map((x) => x.e);
}
