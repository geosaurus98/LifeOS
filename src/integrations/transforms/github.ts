import { z } from "zod";
import { repoSummarySchema, type RepoStatus, type RepoSummary } from "@/domain/schemas";
import { daysBetween, nzDate } from "@/lib/time";

/** The subset of the GitHub REST repository object LifeOS relies on. */
export const ghRepoSchema = z.object({
  full_name: z.string(),
  name: z.string(),
  description: z.string().nullable().default(null),
  language: z.string().nullable().default(null),
  topics: z.array(z.string()).default([]),
  html_url: z.url(),
  homepage: z.string().nullable().default(null),
  pushed_at: z.string().nullable().default(null),
  open_issues_count: z.number().int().default(0),
  stargazers_count: z.number().int().default(0),
  archived: z.boolean().default(false),
  fork: z.boolean().default(false),
  private: z.boolean().default(false),
});
export type GhRepo = z.infer<typeof ghRepoSchema>;

export const ghCommitSchema = z.object({
  sha: z.string(),
  html_url: z.url(),
  commit: z.object({ message: z.string(), author: z.object({ date: z.string() }).nullable().default(null), committer: z.object({ date: z.string() }).nullable().default(null) }),
});

export const ghRunsSchema = z.object({
  workflow_runs: z.array(z.object({ status: z.string().nullable(), conclusion: z.string().nullable() })).default([]),
});

export interface RepoExtras {
  openPullRequests: number | null;
  latestRelease: string | null;
  buildStatus: RepoSummary["buildStatus"];
  commits: z.infer<typeof ghCommitSchema>[];
}

export function buildStatusFromRuns(runs: z.infer<typeof ghRunsSchema>): RepoSummary["buildStatus"] {
  const r = runs.workflow_runs[0];
  if (!r) return "none";
  if (r.status !== "completed") return "running";
  return r.conclusion === "success" ? "success" : r.conclusion === null ? "none" : "failure";
}

export function transformRepo(raw: GhRepo, extras?: Partial<RepoExtras>): RepoSummary {
  const prs = extras?.openPullRequests ?? null;
  return repoSummarySchema.parse({
    fullName: raw.full_name,
    name: raw.name,
    description: raw.description,
    language: raw.language,
    topics: raw.topics,
    htmlUrl: raw.html_url,
    homepage: raw.homepage && /^https?:\/\//.test(raw.homepage) ? raw.homepage : null,
    pushedAt: raw.pushed_at,
    // GitHub counts pull requests in open_issues_count; subtract when we know them.
    openIssues: prs === null ? raw.open_issues_count : Math.max(0, raw.open_issues_count - prs),
    openPullRequests: prs,
    stars: raw.stargazers_count,
    archived: raw.archived,
    fork: raw.fork,
    private: raw.private,
    latestRelease: extras?.latestRelease ?? null,
    buildStatus: extras?.buildStatus ?? "none",
    recentCommits: (extras?.commits ?? []).map((c) => ({
      sha: c.sha,
      message: c.commit.message.split("\n")[0] ?? "",
      date: c.commit.author?.date ?? c.commit.committer?.date ?? raw.pushed_at ?? new Date(0).toISOString(),
      url: c.html_url,
    })),
  });
}

/**
 * A *suggested* classification from activity alone. The user's manual
 * classification always takes precedence — recent activity does not decide status.
 */
export function suggestRepoStatus(repo: Pick<RepoSummary, "archived" | "pushedAt" | "topics" | "name">, today: string): RepoStatus {
  if (repo.archived) return "completed";
  if (repo.topics.some((t) => ["experiment", "experimental", "prototype", "sandbox"].includes(t))) return "experimental";
  if (!repo.pushedAt) return "inactive";
  return daysBetween(nzDate(repo.pushedAt), today) <= 30 ? "active" : "inactive";
}

export function effectiveRepoStatus(repo: RepoSummary, manual: RepoStatus | undefined, today: string): { status: RepoStatus; source: "manual" | "suggested" } {
  if (manual && manual !== "unclassified") return { status: manual, source: "manual" };
  return { status: suggestRepoStatus(repo, today), source: "suggested" };
}
