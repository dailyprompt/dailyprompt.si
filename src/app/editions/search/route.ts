import { editions, formatDate } from "@/lib/data";
import { sectionId, textOf } from "../content";

// Build the searchable text once on the server. A browser gets only the dates
// and short excerpts of matching issues, even for a full-text search.
const index = editions.map(e => {
  const fullDate = new Date(e.date + "T12:00:00Z").toLocaleDateString("en-US", { dateStyle: "full", timeZone: "UTC" });
  const header = [e.date, fullDate, formatDate(e.date), e.headline, e.dek,
    e.review ? "Friday review" : "", e.edition <= 18 ? "Early edition" : ""].join(" ").toLowerCase();
  const blocks = e.sections?.length
    ? e.sections.map((section, i) => ({
        text: textOf(section),
        id: section[1] === "lead" ? "" : sectionId(section, i),
      }))
    : [
        ...e.top_news.map((n, i) => ({ text: [n.title, n.summary, n.source].join(" "), id: "story-" + (i+1) })),
        ...e.new_tools.map(t => ({ text: [t.name, t.category, t.update].join(" "), id: "tools-h" })),
      ];
  return { e, header, blocks: blocks.map(b => ({ ...b, lower: b.text.toLowerCase() })) };
});

function matches(params: URLSearchParams) {
  const q = (params.get("q") || "").trim().replace(/\s+/g, " ").slice(0, 150).toLowerCase();
  const number = q.match(/^(?:#|no\.?\s*|issue\s*)?(\d+)$/);
  const month = params.get("month") || "";
  const review = params.has("review");
  const hits: { date: string; fragment?: string; excerpt?: string }[] = [];
  for (const { e, header, blocks } of index) {
    if ((review && !e.review) || !e.date.startsWith(month)) continue;
    if (number ? e.edition === Number(number[1]) : header.includes(q)) {
      hits.push({ date: e.date });
      continue;
    }
    if (number) continue;
    const found = blocks.find(b => b.lower.includes(q));
    if (!found) continue;
    const at = found.lower.indexOf(q);
    const start = Math.max(0, at - 68);
    const end = at + q.length + 104;
    hits.push({
      date: e.date, fragment: found.id,
      excerpt: (start ? "…" : "") + found.text.slice(start, end) + (end < found.text.length ? "…" : ""),
    });
  }
  return hits;
}

const escapeHtml = (text: string) =>
  text.replaceAll("&", "&amp;").replaceAll("<", "&lt;").replaceAll(">", "&gt;");

// The native GET form still returns a readable, navigable result list with
// JavaScript off. Scripts and any remote resources are unnecessary here.
export function GET(request: Request) {
  const params = new URL(request.url).searchParams;
  const hits = matches(params);
  const headers = {
    "Cache-Control": "private, no-store",
    "X-Robots-Tag": "noindex",
    "Referrer-Policy": "no-referrer",
  };
  if (params.get("view") === "json") return Response.json(hits, { headers });
  const byDate = new Map(editions.map(e => [e.date, e]));
  const rows = hits.map(({ date, excerpt, fragment }) => {
    const e = byDate.get(date)!;
    const target = "/editions/" + encodeURIComponent(date) + (fragment ? "#" + encodeURIComponent(fragment) : "");
    const label = e.edition <= 18 ? " · Early edition" : "";
    return '<article>No. ' + e.edition + ' · ' + formatDate(date) + label +
      '<h2><a href="' + target + '">' + escapeHtml(e.headline) + '</a></h2><p>' +
      escapeHtml(excerpt || e.dek) + '</p></article>';
  });
  const summary = hits.length === 1 ? "1 edition" : hits.length + " editions";
  return new Response(
    '<!doctype html><html lang="en"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">' +
    '<title>Archive search · The Daily Prompt</title><style>html{color-scheme:light dark}body{max-width:46rem;margin:2rem auto;padding:0 1rem;font:1rem/1.6 Georgia,serif;overflow-wrap:anywhere}a{color:inherit}article{border-top:1px solid;padding:1rem 0}h2{line-height:1.25;margin:.6rem 0}</style>' +
    '<main><a href="/editions">← Back to the archive</a><h1>The Daily Prompt</h1><p>' +
    summary + ' found</p>' + rows.join("") + '<a href="/editions">Search again</a></main></html>',
    { headers: { ...headers, "Content-Type": "text/html; charset=utf-8",
      "Content-Security-Policy": "default-src 'none'; style-src 'unsafe-inline'; base-uri 'none'" } },
  );
}
