import { DASHBOARD_CARD_IDS, dashboardConfigSchema, type DashboardCard, type DashboardCardId, type DashboardConfig } from "@/domain/schemas";

export const CARD_META: Record<DashboardCardId, { title: string; description: string }> = {
  priorities: { title: "Today's priorities", description: "Suggested focus based on urgency, importance and available time" },
  calendar: { title: "Today's calendar", description: "Events, conflicts and free time" },
  deadlines: { title: "Upcoming deadlines", description: "Tasks and projects due soon" },
  resolutions: { title: "Resolutions", description: "Yearly habits: log, streaks and weeks hit" },
  tasks: { title: "Outstanding tasks", description: "Inbox and overdue work" },
  projects: { title: "Active projects", description: "Progress across live projects" },
  attention: { title: "Needs attention", description: "Stalled, blocked or late projects" },
  decisions: { title: "Open decisions", description: "Choices awaiting action" },
  trips: { title: "Upcoming trips", description: "Travel projects and bookings" },
  goals: { title: "Goals", description: "Progress towards longer-term goals" },
  apps: { title: "Apps", description: "Shortcuts to your applications" },
  summary: { title: "Daily & weekly summary", description: "A deterministic briefing" },
  github: { title: "Recent GitHub activity", description: "Latest commits across repositories" },
  mail: { title: "Email overview", description: "Important messages (optional)" },
};

const DEFAULTS: Record<DashboardCardId, { visible: boolean; size: DashboardCard["size"]; focus: boolean }> = {
  priorities: { visible: true, size: "lg", focus: true },
  calendar: { visible: true, size: "md", focus: true },
  deadlines: { visible: true, size: "md", focus: true },
  resolutions: { visible: true, size: "md", focus: false },
  tasks: { visible: true, size: "md", focus: false },
  projects: { visible: true, size: "md", focus: false },
  attention: { visible: true, size: "md", focus: true },
  decisions: { visible: true, size: "md", focus: false },
  trips: { visible: true, size: "sm", focus: false },
  goals: { visible: true, size: "md", focus: false },
  apps: { visible: true, size: "sm", focus: false },
  summary: { visible: true, size: "lg", focus: false },
  github: { visible: false, size: "md", focus: false },
  mail: { visible: false, size: "md", focus: false },
};

export function defaultDashboard(): DashboardConfig {
  return {
    version: 1,
    focusMode: false,
    cards: DASHBOARD_CARD_IDS.map((id) => ({ id, ...DEFAULTS[id] })),
  };
}

/**
 * Validate stored configuration, dropping unknown/duplicate cards and appending
 * any cards introduced by newer app versions. Falls back to defaults if invalid.
 */
export function normaliseDashboard(raw: unknown): DashboardConfig {
  const parsed = dashboardConfigSchema.safeParse(raw);
  if (!parsed.success) return defaultDashboard();
  const seen = new Set<DashboardCardId>();
  const cards: DashboardCard[] = [];
  for (const c of parsed.data.cards) {
    if (seen.has(c.id)) continue;
    seen.add(c.id);
    cards.push(c);
  }
  for (const id of DASHBOARD_CARD_IDS) {
    if (!seen.has(id)) cards.push({ id, ...DEFAULTS[id], visible: false });
  }
  return { ...parsed.data, cards };
}

export function moveCard(config: DashboardConfig, id: DashboardCardId, direction: -1 | 1): DashboardConfig {
  const i = config.cards.findIndex((c) => c.id === id);
  const j = i + direction;
  if (i < 0 || j < 0 || j >= config.cards.length) return config;
  const cards = [...config.cards];
  [cards[i], cards[j]] = [cards[j]!, cards[i]!];
  return { ...config, cards };
}

export function updateCard(config: DashboardConfig, id: DashboardCardId, patch: Partial<Omit<DashboardCard, "id">>): DashboardConfig {
  return { ...config, cards: config.cards.map((c) => (c.id === id ? { ...c, ...patch } : c)) };
}

/** Cards to render, honouring visibility and focused mode. */
export function visibleCards(config: DashboardConfig): DashboardCard[] {
  return config.cards.filter((c) => c.visible && (!config.focusMode || c.focus));
}
