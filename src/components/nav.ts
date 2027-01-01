import { AppWindow, CalendarDays, CheckSquare, ClipboardCheck, FolderKanban, GitBranch, Flame, House, Link2, Mail, Menu, NotebookText, Settings, Target, type LucideIcon } from "lucide-react";

export interface NavItem {
  href: string;
  label: string;
  description: string;
  keywords: string;
  icon: LucideIcon;
  group: "core" | "systems" | "other";
}

export const NAV_ALL: NavItem[] = [
  { href: "/", label: "Home", description: "Today's overview", keywords: "dashboard today focus", icon: House, group: "core" },
  { href: "/plan", label: "Plan", description: "Tasks, priorities and planning", keywords: "tasks todo inbox week month", icon: CheckSquare, group: "core" },
  { href: "/projects", label: "Projects", description: "Project dashboard", keywords: "milestones progress stalled", icon: FolderKanban, group: "core" },
  { href: "/goals", label: "Goals & decisions", description: "Longer-term goals and open decisions", keywords: "goals decisions decisionlab", icon: Target, group: "core" },
  { href: "/resolutions", label: "Resolutions", description: "Yearly habits, streaks and weeks hit", keywords: "habits streak weekly monthly routine", icon: Flame, group: "core" },
  { href: "/calendar", label: "Calendar", description: "Events, conflicts and free time", keywords: "schedule events google", icon: CalendarDays, group: "core" },
  { href: "/review", label: "Weekly review", description: "Look back and plan ahead", keywords: "review summary briefing", icon: ClipboardCheck, group: "core" },
  { href: "/apps", label: "Apps", description: "Launcher for your applications", keywords: "launcher shortcuts", icon: AppWindow, group: "systems" },
  { href: "/repos", label: "RepoPulse", description: "GitHub repositories", keywords: "github repos commits issues", icon: GitBranch, group: "systems" },
  { href: "/notion", label: "Notion", description: "Search and linked Notion items", keywords: "knowledge notes pages", icon: NotebookText, group: "systems" },
  { href: "/mail", label: "Email", description: "Optional email overview", keywords: "gmail inbox", icon: Mail, group: "systems" },
  { href: "/connections", label: "Connections", description: "Integration status and setup", keywords: "integrations oauth tokens sync", icon: Link2, group: "systems" },
  { href: "/settings", label: "Settings", description: "Preferences, backup and privacy", keywords: "backup export import theme privacy", icon: Settings, group: "other" },
];

/** Primary destinations on mobile; everything else lives under "More". */
export const MOBILE_NAV: { href: string; label: string; icon: LucideIcon }[] = [
  { href: "/", label: "Home", icon: House },
  { href: "/plan", label: "Plan", icon: CheckSquare },
  { href: "/projects", label: "Projects", icon: FolderKanban },
  { href: "/apps", label: "Apps", icon: AppWindow },
  { href: "/more", label: "More", icon: Menu },
];
