import { z } from "zod";
import type { RepoSummary } from "@/domain/schemas";
import { ghCommitSchema, ghRepoSchema, ghRunsSchema, buildStatusFromRuns, transformRepo, type RepoExtras } from "@/integrations/transforms/github";
import type { IntegrationResponse, ServerAdapter, ServerEnv } from "@/integrations/types";
import { failureFromException, getJson, UpstreamFailure } from "./errors";

const API = "https://api.github.com";
const DETAIL_LIMIT = 12;

function headers(env: ServerEnv): HeadersInit {
  const h: Record<string, string> = { Accept: "application/vnd.github+json", "X-GitHub-Api-Version": "2022-11-28", "User-Agent": "lifeos-readonly" };
  if (env.GITHUB_TOKEN) h.Authorization = `Bearer ${env.GITHUB_TOKEN}`;
  return h;
}

async function optional<T>(fn: () => Promise<T>): Promise<T | null> {
  try {
    return await fn();
  } catch (err) {
    // 404 (no releases, no workflows) is normal; rate limits and auth failures must surface.
    if (err instanceof UpstreamFailure && err.response.status === "error") return null;
    throw err;
  }
}

export const githubAdapter: ServerAdapter<RepoSummary, void> = {
  id: "github",
  requiredEnv: [],
  isConfigured: () => true,
  async fetch(env, _params, fetchImpl): Promise<IntegrationResponse<RepoSummary>> {
    const user = env.GITHUB_USER || "geosaurus98";
    const authed = Boolean(env.GITHUB_TOKEN);
    const listUrl = authed
      ? `${API}/user/repos?per_page=100&sort=pushed&affiliation=owner`
      : `${API}/users/${encodeURIComponent(user)}/repos?per_page=100&sort=pushed`;
    try {
      const rawList = await getJson(fetchImpl, listUrl, { headers: headers(env) }, "GitHub");
      const parsed = z.array(ghRepoSchema).safeParse(rawList);
      if (!parsed.success) return { status: "error", message: "GitHub returned repository data in an unexpected format." };
      const repos = parsed.data;

      const detailed = new Map<string, Partial<RepoExtras>>();
      if (authed) {
        const top = repos.filter((r) => !r.archived).slice(0, DETAIL_LIMIT);
        await Promise.all(
          top.map(async (r) => {
            const base = `${API}/repos/${r.full_name}`;
            const [commits, prs, release, runs] = await Promise.all([
              optional(() => getJson(fetchImpl, `${base}/commits?per_page=3`, { headers: headers(env) }, "GitHub")),
              optional(() => getJson(fetchImpl, `${base}/pulls?state=open&per_page=100`, { headers: headers(env) }, "GitHub")),
              optional(() => getJson(fetchImpl, `${base}/releases/latest`, { headers: headers(env) }, "GitHub")),
              optional(() => getJson(fetchImpl, `${base}/actions/runs?per_page=1`, { headers: headers(env) }, "GitHub")),
            ]);
            const extras: Partial<RepoExtras> = {};
            const c = z.array(ghCommitSchema).safeParse(commits);
            if (c.success) extras.commits = c.data;
            const p = z.array(z.unknown()).safeParse(prs);
            if (p.success) extras.openPullRequests = p.data.length;
            const rel = z.object({ tag_name: z.string() }).safeParse(release);
            if (rel.success) extras.latestRelease = rel.data.tag_name;
            const rn = ghRunsSchema.safeParse(runs);
            if (rn.success) extras.buildStatus = buildStatusFromRuns(rn.data);
            detailed.set(r.full_name, extras);
          }),
        );
      }

      const items = repos.map((r) => transformRepo(r, detailed.get(r.full_name)));
      return {
        status: "connected",
        items,
        notes: authed ? [] : ["Public repositories only. Add GITHUB_TOKEN for private repositories, pull request counts and build status."],
      };
    } catch (err) {
      if (err instanceof UpstreamFailure) return err.response as IntegrationResponse<RepoSummary>;
      return failureFromException(err, "GitHub");
    }
  },
};
