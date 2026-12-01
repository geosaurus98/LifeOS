# LifeOS

A personal operating system you open every morning. It answers five questions: **what to focus on today, what is coming up, which projects need attention, which decisions are unresolved, and how you are progressing towards your goals.**

LifeOS is local-first (your data lives in your browser's IndexedDB), installable as a PWA on phone and Windows, and works fully **without any credentials**. GitHub, Notion, Google Calendar and Gmail are optional, read-only integrations. It does not rebuild your other apps (FormLab, DecisionLab, Trip Budget Explorer, Cull, …); it links to them.

Conventions: New Zealand English, NZD, metric, Monday-start weeks, 24-hour time, Pacific/Auckland.

## Quick start

Requires Node 20+.

```bash
npm install
npm run dev
```

Open http://localhost:3000, then **Settings → Load demo data** to explore a clearly labelled sample workspace (removable in one click).

| Command | Purpose |
| --- | --- |
| `npm run check` | typecheck, lint, unit tests and production build |
| `npm test` | Vitest unit and integration tests |
| `npm run e2e` | Playwright end-to-end tests (builds and serves the app) |
| `npm run build && npm start` | production build (enables the service worker / PWA) |

For e2e in an environment with a pre-installed Chromium, set `PW_CHROMIUM_PATH` to its executable.

## What is in it

See [docs/ROADMAP.md](docs/ROADMAP.md) for the honest implemented / partial / planned list. Summary:

- **Home**: configurable dashboard (reorder, resize, hide, focus mode) with priorities, calendar, deadlines, tasks, projects, attention list, decisions, trips, goals, apps, summaries, GitHub and email cards.
- **Plan**: inbox, today/week/month views, importance, deadlines, estimates, energy, contexts, recurrence, dependencies, carry-forward and explainable suggested priorities.
- **Projects**: milestones, progress, next actions, blockers, repos, documents, stalled detection (configurable), overview grouping.
- **Goals & decisions**: goals by area with milestones, pace and linked projects; decisions link out to DecisionLab.
- **Apps**: editable launcher with favourites, recents, search, categories, grid/list. Add apps without code changes.
- **RepoPulse**: GitHub inventory with manual classification (active / inactive / experimental / completed). Activity only *suggests*.
- **Calendar, Email, Notion, Connections**: read-only integrations with explicit status, provenance and error states.
- **Weekly review** and daily briefing: deterministic, computed from your data.
- **Ctrl K** command palette and mobile search; quick add understands `Book flights fri #travel !3 ~45m`.

## Integrations

All integrations are optional and read-only. Requests go from the browser to this app's own server routes, which hold the tokens; tokens never reach the browser. Data is cached on-device with provenance (`live` or `demo`, with a fetched-at time) so the UI can always say where something came from and works offline.

**Access key.** Because routes use your tokens, they refuse to answer unless `LIFEOS_ACCESS_KEY` is set on the server (local `npm run dev` is the only exception). Enter the same key under **Connections**; it is stored only on that device and is excluded from backups.

| Service | Server configuration | Access requested |
| --- | --- | --- |
| GitHub | none for public repos; `GITHUB_TOKEN` (fine-grained, read-only) for private repos, PRs, releases, builds | Metadata, Contents, Issues, Pull requests, Actions: read |
| Notion | `NOTION_TOKEN` (internal integration; share pages with it) | read content only |
| Google Calendar | `GOOGLE_CLIENT_ID`, `GOOGLE_CLIENT_SECRET`, `GOOGLE_REFRESH_TOKEN` | `calendar.calendarlist.readonly`, `calendar.events.readonly` |
| Gmail | same Google values; optional `GMAIL_FOLLOWUP_LABEL`, `GMAIL_TRAVEL_LABEL` | `gmail.metadata` only (no bodies, no search, no send) |

Copy `.env.example` to `.env.local`. Get a Google refresh token with `node scripts/google-auth.mjs` (add `--no-gmail` to skip email).

**Notion** is never assumed to have any structure: add database mappings (database, title/status/due property names, which values mean done) under **Notion**. "Sync into Plan" creates tasks idempotently (matched by external key, then URL), never overwrites locally owned fields, and keeps your local edit when both sides changed. Nothing is ever written to Notion.

**Not yet verified against live APIs.** The adapters are tested against mocked responses shaped from the official API documentation; they have not been run against your accounts. Expect to adjust on first real connection. Demonstration data is hand-written, always labelled "Demo data · not live", and never presented as live.

### Your other apps

Browsers isolate each origin's IndexedDB, so LifeOS cannot read FormLab, DecisionLab, Cull or others directly, and does not try. It links to them (launcher, project repos, decision deep links). Their JSON backups are the supported way to share data. **Settings → Import from your apps** reads a FormLab backup (keeps only a snapshot: last workout, workouts in the last 7/28 days, food-log days, weight trend, shown on an optional dashboard card) or an unencrypted DecisionLab backup (adds decisions still being *considered* as open decisions linked to DecisionLab; no transactions, accounts, budgets or amounts are read or kept). Imports are idempotent, never overwrite your edits, and the snapshot is as of the backup, not live. Delete DecisionLab backup files afterwards: they contain your financial data. Cull, Trip Budget Explorer and encrypted DecisionLab backups are not supported yet. I could only read the public clones of DecisionLab, FormLab, Trip Budget Explorer and Cull while designing this; the other repositories were not inspected, so their launch URLs are blank until you add them.

## Privacy

- Data stays in your browser unless you export it. No analytics, accounts or cloud sync.
- Backups exclude the access key, cached external data and (by default) demo data.
- Email: metadata only, never bodies, never sent anywhere. No AI provider is connected; consent switches (off by default) gate any future AI use per category, enforced in `src/engine/privacy.ts`.
- Never commit `.env*`, tokens, backups or financial data. Keep financial-services client data out of LifeOS entirely.

## Local-only vs cloud sync (trade-offs)

| | Local-only (current) | Cloud sync (planned) |
| --- | --- | --- |
| Privacy | Strongest: nothing leaves the device | Data on a server you must secure |
| Offline | Full | Needs a local cache + conflict resolution |
| Multi-device | Manual via backup/restore | Automatic |
| Cost/ops | None | Hosting, auth, row-level security, migrations |
| Risk | Losing the device/profile loses data: back up | Account/security exposure |

Planned design: Supabase (or similar) with Postgres row-level security keyed on the user, per-record `updatedAt` last-writer-wins (the merge function already exists for imports), and secrets kept server-side.

## Deployment

LifeOS needs a Node host for the integration routes (Vercel, Fly, a VPS). Set `LIFEOS_ACCESS_KEY` and any integration variables in the host's environment. For a pure local-first static deployment without integrations you can still use it as-is; the routes will simply answer "locked". Install on a phone from the HTTPS URL (Share → Add to Home Screen / Install app) and on Windows via Edge/Chrome → Install.

## Architecture

See [docs/ARCHITECTURE.md](docs/ARCHITECTURE.md) and [docs/DATA_MODEL.md](docs/DATA_MODEL.md).
