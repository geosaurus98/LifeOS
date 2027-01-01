# Roadmap

Legend: ✅ implemented and tested · 🟡 partial · ⬜ planned

## Phase 1: core
- ✅ Responsive shell (sidebar / mobile bottom nav), light/dark, keyboard access
- ✅ Dashboard: 14 cards, reorder, resize, hide, focus mode
- ✅ Tasks, inbox, recurrence, dependencies, contexts, estimates, energy, carry-forward
- ✅ Projects, milestones, progress, inactivity detection, overview
- ✅ Goals and decisions (DecisionLab links)
- ✅ Resolutions: yearly habits with weekly/monthly targets, goal link, log/undo/backdate, pause, streak and weeks-hit tallies, backup v3
- ⬜ Resolutions: per-period target history, calendar heatmap, show linked habits on the Goals page
- ✅ Launcher (add/edit/favourite/recent/search, grid/list)
- ✅ Local DB with migrations; JSON export/import (replace/merge); demo workspace
- ✅ PWA manifest, icons, offline service worker
- 🟡 Drag-and-drop dashboard reordering (buttons only)

## Phase 2: integrations (read-only; unverified against live accounts)
- 🟡 GitHub: inventory, commits, PRs, releases, builds, RepoPulse classification. Milestones not shown; issues counts only
- 🟡 Notion: search, mapped databases, sync into tasks. No page-content display
- 🟡 Google Calendar: multi-calendar, day/week/month, conflicts, free time, countdowns, deep links. Refresh-token auth only (no in-app OAuth flow)
- 🟡 Gmail: metadata overview with on-device classification. Metadata scope cannot search, so travel/commitment detection covers listed messages only
- ✅ Connection management, status and error states, provenance

## Phase 3: intelligence
- ✅ Daily briefing, weekly review, suggested priorities, inactivity detection (deterministic)
- ⬜ Optional AI summaries (consent gate and interface exist; no provider)

## Phase 4: advanced
- ⬜ Cross-device sync (design in README)
- ⬜ Confirmed write actions (calendar time blocks, etc.)
- ⬜ Import from FormLab / DecisionLab / Cull JSON exports
- ⬜ Notifications
- ⬜ Multi-user auth for the server routes beyond the shared access key
