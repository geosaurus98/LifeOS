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

- **Home**: configurable dashboard (reorder, resize, hide, focus mode) with priorities, calendar, deadlines, resolutions, tasks, projects, attention list, decisions, trips, goals, apps, summaries, GitHub and email cards.
- **Plan**: inbox, today/week/month views, importance, deadlines, estimates, energy, contexts, recurrence, dependencies, carry-forward and explainable suggested priorities.
- **Projects**: milestones, progress, next actions, blockers, repos, documents, stalled detection (configurable), overview grouping.
- **Goals & decisions**: goals by area with milestones, pace and linked projects; decisions link out to DecisionLab.
- **Resolutions**: yearly habits with a per-week or per-month target, optional link to a goal, one-tap logging with undo and backdating, progress this period, streak, and "weeks hit this year" (e.g. `28 of 40 weeks at 3×`). Pause a habit while travelling and those periods are skipped rather than counted as misses. Works offline; stored on-device and included in backups. You enter your own habits in the app; none are shipped. See [Resolutions](#resolutions).
- **Apps**: editable launcher with favourites, recents, search, categories, grid/list. Add apps without code changes.
- **RepoPulse**: GitHub inventory with manual classification (active / inactive / experimental / completed). Activity only *suggests*.
- **Calendar, Email, Notion, Connections**: read-only integrations with explicit status, provenance and error states.
- **Weekly review** and daily briefing: deterministic, computed from your data.
- **Ctrl K** command palette and mobile search; quick add understands `Book flights fri #travel !3 ~45m`.

## Resolutions

Goals and recurring tasks were not reused for the counting, because neither can express "3 times a week" or keep a history: completing a recurring task creates a new unlinked task, and goals only track milestones. Resolutions use two small tables (`habits`, `habitLogs`) and link to a goal through `goalId`.

- A **period** is a Monday-start week or a calendar month (Pacific/Auckland). Each finished period is *hit* (target reached), *missed*, or *skipped* (not hit, but paused on at least one day of it).
- **Streak** = consecutive hit periods up to now. Skipped periods don't add to it or break it, and the current unfinished period never breaks it.
- **This year** counts hit periods out of finished, non-skipped periods since the habit's start date. Weeks belong to the year that contains their Thursday (ISO), so some years have 53.
- **Pause** from the card (pause/resume), or plan a date range in the editor. **Backdate** from any day since the habit's first counted period up to today; future days are refused. **Undo** appears after each log for a few seconds, and any log can be removed from the habit's history on the Resolutions page.
- The target currently set applies to the whole history; changing it is not recorded. Several logs on one day are allowed.
- Archiving keeps history; deleting removes the habit and its logs.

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

Browsers isolate each origin's IndexedDB, so LifeOS cannot read FormLab, DecisionLab, Cull or others directly, and does not try. It links to them (launcher, project repos, decision deep links). Their JSON/CSV exports are the supported way to share data; importing them is planned, not built. I could only read the public clones of DecisionLab, FormLab, Trip Budget Explorer and Cull while designing this; the other repositories were not inspected, so their launch URLs are blank until you add them.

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

## Deployment and installing on your phone

LifeOS needs a Node host for the integration routes (Vercel, Fly, a VPS). Resolutions, Plan and the rest of the local-first app need no server-side configuration at all. Phones only offer to install a web app, and only run its service worker, over **HTTPS**, so a plain `http://<laptop-ip>:3000` address won't work for installing.

**Vercel (simplest, free hobby tier).**
1. Sign in at vercel.com with GitHub and choose **Add New → Project**, then import this repository. Vercel detects Next.js; leave the build settings alone.
2. Deploy. No environment variables are needed for Resolutions. Add `LIFEOS_ACCESS_KEY` and any integration tokens under **Settings → Environment Variables** only if you want those integrations (see above).
3. Use the **production** domain (for example `your-project.vercel.app`, or your own domain). Preview-deployment URLs can sit behind Vercel's deployment protection, which blocks the manifest and service worker.
4. Decide on the domain before you start using it. Browser storage belongs to the exact origin, so moving to a different domain starts with empty data (restore a backup to bring it across).

**Install.** iPhone: open the URL in **Safari → Share → Add to Home Screen**. Android: **Chrome → ⋮ → Install app**. Windows: Edge/Chrome → Install.

**Things to know.**
- The URL is public, but it holds no data: everything you enter is stored in that browser on that device. A phone and a laptop do **not** sync; move data between them with **Settings → Download backup / Restore**.
- Open the app once online, then it works offline. On iPhone, use the Home Screen icon rather than a Safari tab: Safari may clear site data for sites unused for a while, and installed apps are treated more gently. Download a backup regularly either way.
- Because the repository is public, keep tokens in the host's environment variables, never in the code.

## Architecture

See [docs/ARCHITECTURE.md](docs/ARCHITECTURE.md) and [docs/DATA_MODEL.md](docs/DATA_MODEL.md).
