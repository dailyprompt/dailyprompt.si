// Run from the repository root. This scanner records signals only. It never
// edits listings, dates, editions or picks. A rendered source still needs review.
import { readFileSync, writeFileSync, existsSync, readdirSync } from "node:fs";
import { createHash } from "node:crypto";
import { pathToFileURL } from "node:url";

const read = file => JSON.parse(readFileSync(file, "utf8"));
const day = 86400000;
export const pacificDate = () => new Date().toLocaleDateString("en-CA", { timeZone: "America/Los_Angeles" });

export function reviewQueue(tools, categories, editions, today) {
  const age = date => (Date.parse(today) - Date.parse(date)) / day;
  const friday = new Date(today).getUTCDay() === 5;
  const radar = editions.filter(e => age(e.date) >= 0 && age(e.date) < 7)
    .flatMap(e => e.new_tools.map(({name, slug, category, url}) => ({date:e.date, name, slug, category, url})));
  // Rotate the oldest 1/18th on each weekday. Include every overdue entry
  // even after missed runs. Repeated runs on one date get the same quota.
  const quota = Math.ceil(tools.length / 18);
  const remaining = quota - tools.filter(t => t.updated === today).length;
  const verify = tools.filter(t => t.updated < today)
    .sort((a,b) => a.updated.localeCompare(b.updated) || a.slug.localeCompare(b.slug))
    .filter((t,i) => i < remaining || age(t.updated) >= 25)
    .map(t => t.slug);
  return { today, friday, verify, radar,
    reviewPicks: friday ? categories.map(c => c.slug) : [],
    revisitNews: categories.filter(c => friday || age(c.noteworthy.date) >= 28).map(c => c.slug) };
}

// Compare price/allowance language, ignoring page chrome, markup and order.
// A match is never evidence that a listing was reverified.
export function signal(html) {
  const plain = html.replace(/<(script|style|svg|noscript)\b[^>]*>[\s\S]*?<\/\1>/gi, " ")
    .replace(/<[^>]*>|&nbsp;/g," ").replace(/\s+/g," ").toLowerCase();
  const terms = plain.match(/[$€£]\s*\d+(?:[.,]\d+)?|[\d,]+\s*(?:minutes?|credits?|hours?|tasks?|messages?|videos?|requests?)\b|\b(?:free|trial|unlimited|discontinued|retired|sunset|no longer available)\b/g);
  return terms ? createHash("sha256").update([...new Set(terms)].sort().join("|")).digest("hex") : null;
}

async function scan(url) {
  const response = await fetch(url, { signal: AbortSignal.timeout(15000), redirect: "manual" });
  if (!response.ok || !response.headers.get("content-type")?.includes("text/html")) {
    await response.body?.cancel();
    return { flag: response.status + " check in browser" };
  }
  let body = "";
  const decoder = new TextDecoder();
  for await (const bytes of response.body) {
    body += decoder.decode(bytes, {stream:true});
    if (body.length > 3_000_000) break;
  }
  if (/verify you are human|challenge-platform|<title>just a moment|captcha challenge/i.test(body))
    return { flag: "confirm in browser" };
  return { hash: signal(body) };
}

async function main() {
  const tools = read("data/tools.json"), categories = read("data/categories.json");
  const editions = readdirSync("data/editions").filter(f => /^\d{4}-\d\d-\d\d\.json$/.test(f))
    .sort().reverse().slice(0,7).map(f => read("data/editions/" + f));
  console.log(JSON.stringify(reviewQueue(tools,categories,editions,pacificDate()), null, 2));
  if (!process.argv.includes("--scan")) return;
  const cache = ".directory-signals.json";
  const previous = existsSync(cache) ? read(cache) : {};
  const next = {...previous};
  const urls = new Set(tools.flatMap(t => [t.url,t.source_url]));
  for (const c of categories) urls.add(c.noteworthy.source);
  for (const folder of ["data/pages","data/category-extras"]) {
    for (const file of readdirSync(folder).filter(name => name.endsWith(".json"))) {
      JSON.parse(readFileSync(folder+"/"+file, "utf8"), (key,value) => {
        if (key === "source" && value) urls.add(value);
        return value;
      });
    }
  }
  const queue = [...urls];
  let reached = 0;
  await Promise.all(Array.from({length:5}, async () => {
    while (queue.length) {
      const url = queue.shift();
      if (!url.startsWith("https://")) throw Error("Expected HTTPS");
      const {flag,hash} = await scan(url).catch(() => ({flag:"request failed"}));
      if (flag) { console.log(flag, url); continue; }
      reached++;
      if (!hash && tools.some(t=>t.source_url===url)) console.log("Review rendered plan", url);
      if (previous[url] && hash !== previous[url]) console.log("Source changed",url);
      if (hash) next[url] = hash;
    }
  }));
  console.log("HTML responses",reached,"of",urls.size);
  if (!reached) throw Error("No pages reached. Check network access.");
  writeFileSync(cache,JSON.stringify(next,null,2)+"\n");
}
if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) await main();
