# Architecture

Next.js (App Router) + React + TypeScript (strict, `noUncheckedIndexedAccess`) + Tailwind v4. Local persistence with Dexie. Zod validates everything crossing a boundary.

## Layers (imports flow downwards only)

```
src/app, src/components   UI and presentation (client components; read data via hooks)
src/hooks                 Dexie live queries and integration hooks
src/engine                Pure business logic: no React, no Dexie, no Date.now()
src/db                    Persistence: schema + migrations, repositories, backup, demo seed
src/integrations          Shared integration types, validated transforms, client, demo data
src/server                Server-only: auth, upstream fetchers (adapters), error mapping, token exchange
src/domain                Zod schemas and inferred types (imports nothing else)
src/lib                   time (Pacific/Auckland), ids, link safety
```

Engines receive `today`/`now` as arguments, which is what makes prioritisation, recurrence, calendar and review logic deterministic and testable.

## Decisions and trade-offs

- **Next.js over Vite** (despite your other apps): the integration layer needs server routes to hold tokens. The UI itself is client-rendered; pages render only after the shell mounts so Dexie-backed state never causes hydration mismatches.
- **Local-first, calendar dates as strings.** `YYYY-MM-DD` NZ dates never shift when the device time zone changes; instants are UTC ISO strings; conversion goes through `src/lib/time.ts` (DST-tested).
- **Resolutions** (`engine/habits.ts`): habits and their logs are separate tables so history is never rewritten; every figure (streak, period progress, weeks hit) is derived from the logs on read, with `today` injected. Pausing is data on the habit, so a skipped week is computed, not stored.
- **Integration adapter interface** (`ServerAdapter<T, P>` in `src/integrations/types.ts`): `id`, `requiredEnv`, `isConfigured`, `fetch(env, params, fetchImpl)`. Add a service by adding an adapter + route; `fetchImpl` injection keeps tests off the network. Responses use a closed set of connection states (`connected`, `not_configured`, `locked`, `expired`, `rate_limited`, `unavailable`, `offline`, `error`).
- **Cache with provenance.** One cache row per integration with `source: live|demo` and `fetchedAt`. A failed refresh never overwrites good cached data; cached demo data is never reported as live.
- **Sync rules** (`engine/sync.ts`): match by external key then URL; external fields (title, due, done) follow the source unless edited locally since last sync (then local wins, field pinned, conflict reported); locally owned fields never overwritten.
- **Security:** tokens only in server env; routes require `LIFEOS_ACCESS_KEY` (timing-safe compare) except in dev; security headers in `next.config.ts`; stored URLs are only opened if `http(s)`.
- **PWA:** manifest, generated icons, hand-written service worker (cache-first shell, never caches `/api`).
- **Optional AI:** `AiProvider` interface and consent gate exist; no provider is wired in.
