import type { ExternalLink, LinkKind } from "@/domain/schemas";

export function inferLinkKind(url: string): LinkKind {
  try {
    const host = new URL(url).hostname.toLowerCase();
    if (host.endsWith("notion.so") || host.endsWith("notion.site")) return "notion";
    if (host === "github.com" || host.endsWith(".github.com")) return "github";
    if (host === "mail.google.com") return "email";
    if (host === "calendar.google.com") return "calendar";
  } catch {
    /* fall through */
  }
  return "web";
}

/** Parse one URL per line into links, ignoring anything that is not an http(s) URL. */
export function parseLinks(text: string): ExternalLink[] {
  const out: ExternalLink[] = [];
  for (const line of text.split("\n")) {
    const url = line.trim();
    if (!/^https?:\/\//i.test(url)) continue;
    try {
      new URL(url);
    } catch {
      continue;
    }
    out.push({ kind: inferLinkKind(url), url });
  }
  return out;
}

export function linksToText(links: readonly ExternalLink[]): string {
  return links.map((l) => l.url).join("\n");
}

/** Only allow http(s) URLs to be opened from stored data. */
export function safeHref(url: string): string | null {
  return /^https?:\/\//i.test(url) ? url : null;
}
