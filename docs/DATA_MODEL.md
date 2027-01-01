# Data model

Source of truth: `src/domain/schemas.ts` (Zod). Every record has `origin: local | demo | external`.

| Table | Key fields |
| --- | --- |
| `tasks` | title, status (inbox/todo/doing/done/cancelled), importance 1–4, due, scheduled, estimateMin, energy, context, projectId, goalId, dependsOn[], recurrence, links[], externalKey, localOverrides[], carriedCount, completedAt, lastSyncedAt |
| `projects` | name, category, status (idea/active/paused/blocked/completed/archived), importance, deadline, milestones[], blockers[], dependsOnProjectIds[], links[], repos[], notionPageId, lastActivityAt |
| `goals` | title, area (8 areas), status, targetDate, milestones[], projectIds[] |
| `decisions` | title, context, status, dueBy, outcome, decisionLabUrl, projectId, goalId |
| `apps` | name, url, icon, category, favourite, repo, integration note, lastOpenedAt, openCount |
| `habits` | title, period (week/month), target, goalId, startDate, pauses[] (`from`, `to` or null = until resumed), status (active/archived), notes |
| `habitLogs` | habitId, date (NZ `YYYY-MM-DD`). One row per completion; undo deletes the row |
| `repoClasses` | fullName, status (manual), priority, category |
| `external` | one row per integration: provenance (`live`/`demo`, fetchedAt) + validated items |
| `kv` | `settings`, `dashboard`, `initialised` |

Schema versions are in `src/db/database.ts` (v1 → v2 backfills task sync fields → v3 adds indexes → v4 adds `habits` and `habitLogs`; new tables only, so existing rows need no upgrade). Never edit a shipped version; add a new one with an upgrade function (covered by a migration test).

## Backup format

`{ format: "lifeos-backup", version: 3, exportedAt, includesDemo, data: { tasks, projects, goals, decisions, apps, repoClasses, habits, habitLogs, settings, dashboard } }`. Older versions load via schema defaults (v1/v2 files have no habits); newer versions are refused. A **replace** from a pre-v3 file leaves this device's habits alone, since that file never knew about them. Logs whose habit is missing are skipped and counted. Restore is transactional (replace) or newest-`updatedAt`-wins (merge). Invalid records are skipped and counted.

## Integration boundaries

External data (repos, events, mail, Notion items) is cached, never merged into core tables, except Notion "tasks" mappings, which become tasks via the sync rules. LifeOS never writes to any external service.
