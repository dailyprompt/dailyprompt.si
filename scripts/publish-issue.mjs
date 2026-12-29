/**
 * Publish saved Daily Prompt issues. Each file is a saved edition document, <date>.json.
 * node scripts/publish-issue.mjs --needed                  weekdays not on the website yet
 * node scripts/publish-issue.mjs --check <folder> [date]   dry run, changes nothing
 * node scripts/publish-issue.mjs --publish <folder>        commit and push to main
 * node scripts/publish-issue.mjs --status [date]           did it reach the website and the email?
 *
 * Add --contacts-ok when a held phone number or email address belongs to a company or public service.
 *
 * Publishing first asks GitHub (leaderboard.yml) for that morning's Arena rankings and waits about a minute.
 * Pushing today's issue between 6 and 10 a.m. Pacific also sends the email (newsletter.yml).
 * A missed day never holds up today's issue. It is added to the website later, without an email.
 */
import { readFile, readdir, writeFile } from "node:fs/promises";
import { execFileSync } from "node:child_process";
import { join, resolve } from "node:path";
import { setTimeout as wait } from "node:timers/promises";
import { fileURLToPath } from "node:url";
import { importEdition, pacific } from "./import-archive.mjs";
import { digest } from "./newsletter-email.mjs";

const root = fileURLToPath(new URL("../", import.meta.url));
const folder = join(root, "data/editions");
const repo = "dailyprompt/dailyprompt.si";
const isIssue = name => /^\d{4}-\d\d-\d\d\.json$/.test(name);
const json = async file => JSON.parse(await readFile(file, "utf8"));
const weekday = date => new Date(date + "T12:00Z").getUTCDay() % 6 !== 0;
export const publicationTitle = ({ edition, date }) => `Publish The Daily Prompt No. ${edition} for ${date}`;

// Only things that never belong in a public issue. Everyday words such as "password"
// and links to claude.ai or chatgpt.com product pages are fine.
// A company or public service may appear with its phone number or email address, so those two
// can be accepted with --contacts-ok after someone has looked at them.
const contacts = [
  ["an email address", /[\w.+-]+@[\w-]+(?:\.[\w-]+)*\.[a-z]{2,}\b/i],
  ["a phone number", /(?<![\w/.-])(?:\+?1[ .-])?(?:\(\d{3}\) ?|\d{3}[ .-])\d{3}[ .-]\d{4}(?![\w-])/],
];
const privateText = [
  ["a card or Social Security number", /(?<![\w/.-])(?:\d{4}([ -]?)\d{4}\1\d{4}\1\d{4}|\d{3}-\d\d-\d{4})(?![\w-])/],
  ["a key or token", /\b(?:sk-[\w-]{16,}|re_\w{16,}|gh[opsu]_\w{20,}|github_pat_\w{20,}|AKIA[A-Z0-9]{16}|xox[abprs]-[\w-]{10,})|-----BEGIN /],
  ["a file path from a computer", /\/Users\/\w|\/home\/\w+\/|\b[A-Z]:\\|file:\/\//],
  ["a link to a private chat or project", /claude\.ai\/(?:chat|project|code\/(?:session|project|artifact))[/_]|chatgpt\.com\/(?:c|g\/[^\s"]+\/c)\/|\/\/(?:localhost|127\.|10\.|192\.168\.)/i],
  ["a link that carries a sign-in", /https?:\/\/[^\s/"@]+:[^\s/"@]+@|[?&](?:access_token|api_key|token|sig|signature)=/i],
  ["broken text", /\[object Object\]|\[MaxDepth\]|lorem ipsum/i],
];
function strings(value, found = []) {
  if (typeof value === "string") found.push(value);
  else if (value && typeof value === "object") Object.values(value).forEach(v => strings(v, found));
  return found;
}
export function privacyProblems(document, terms = [], contactsOk = false) {
  const all = strings(document);
  const rules = [...(contactsOk ? [] : contacts), ...privateText, ...terms.map(t => t.trim()).filter(Boolean).map(t =>
    ["a private term", new RegExp("(?<!\\w)" + t.replace(/[.*+?^${}()|[\]\\]/g, "\\$&") + "(?!\\w)", "i")])];
  // Say which kind of problem and where, without repeating the private value in a log.
  return rules.flatMap(([kind, pattern]) => {
    const hit = all.find(s => pattern.test(s));
    return hit === undefined ? [] : [`${kind}, in the text starting "${hit.replace(pattern, "[removed]").slice(0, 60)}"`];
  });
}

// Recent weekdays without an issue on the website, oldest first, ending with today.
export function neededDates(today, published, days = 10) {
  const have = new Set(published), first = [...have].sort()[0] ?? today, needed = [];
  for (let back = days; back >= 0; back--) {
    const date = new Date(Date.parse(today + "T12:00Z") - back * 864e5).toISOString().slice(0, 10);
    if (weekday(date) && date > first && !have.has(date)) needed.push(date);
  }
  return needed;
}

// Decide what can go out. A bad or missing older issue is reported and never holds up a good one.
export function plan(documents, existing, today, { tools = [], aliases = {}, terms = [], contactsOk = false } = {}) {
  const accepted = [], held = [], notes = [];
  // Today's issue is placed first, so an older one with a clashing number can't displace it.
  const order = Object.keys(documents).sort((a, b) => (b === today) - (a === today) || a.localeCompare(b));
  for (const date of order) {
    const old = existing.find(e => e.date === date);
    if (old) { notes.push(`No. ${old.edition} (${date}) is already published.`); continue; }
    try {
      const saved = documents[date].data ?? documents[date];
      if (saved.date !== date || date > today || !weekday(date)) throw new Error("The date doesn't match a past or current weekday");
      const problems = privacyProblems(saved, terms, contactsOk);
      if (problems.length) throw new Error("Contains " + problems.join("; "));
      const record = importEdition(saved, tools, aliases);
      if (record.format !== 2) throw new Error("Not in the current format");
      const others = [...existing, ...accepted];
      if (others.some(e => e.date < date ? e.edition >= record.edition : e.edition <= record.edition))
        throw new Error(`No. ${record.edition} is out of order with the published issues`);
      const size = Buffer.byteLength(digest(record, date, "Preview address").html);
      if (size >= 85000) throw new Error("The email is too long for Gmail to show in full");
      accepted.push(record);
    } catch (error) {
      held.push({ date, why: error.message.split("\n")[0] });
    }
  }
  accepted.sort((a, b) => a.date.localeCompare(b.date));
  return { today: accepted.find(e => e.date === today) ?? null, late: accepted.filter(e => e.date !== today), held, notes };
}

const run = (command, ...args) => execFileSync(command, args, { cwd: root, encoding: "utf8", stdio: ["ignore", "pipe", "pipe"] }).trim();
const git = (...args) => run("git", ...args);
const api = (path, filter) => run("gh", "api", `repos/${repo}/${path}`, "--jq", filter);
function pacificMinutes(now = new Date()) {
  const [h, m] = now.toLocaleTimeString("en-GB", { timeZone: "America/Los_Angeles" }).split(":").map(Number);
  return h * 60 + m;
}

async function prepare(input, today) {
  const files = (await readdir(input)).filter(isIssue);
  const [tools, aliases, existing, entries] = await Promise.all([
    json(join(root, "data/tools.json")), json(join(root, "data/new-tools-map.json")),
    readdir(folder).then(names => Promise.all(names.filter(isIssue).map(n => json(join(folder, n))))),
    Promise.all(files.map(async f => [f.slice(0, 10), await json(join(input, f))])),
  ]);
  const terms = (process.env.PRIVATE_TERMS ?? "").split(",");
  const result = plan(Object.fromEntries(entries), existing, today, { tools, aliases, terms, contactsOk: process.argv.includes("--contacts-ok") });
  for (const note of result.notes) console.log(note);
  for (const e of result.late) console.log(`Ready, website only: No. ${e.edition} (${e.date}), a missed issue.`);
  for (const h of result.held) console.log(`HELD ${h.date}: ${h.why}.`);
  if (result.today) {
    const e = result.today;
    console.log(`Ready: No. ${e.edition} (${e.date}), "${e.headline}"`);
    console.log("Sections: " + e.sections.slice(1).map(s => s[1] === "week" ? "Week in review" : s[2][0][2][0].trim()).join(", "));
    console.log("Email subject: " + digest(e, e.date, "Preview address").subject);
  } else if (!(result.done = existing.some(e => e.date === today))) console.log(`NOT READY: no publishable issue for ${today}.`);
  return result;
}

// GitHub starts scheduled jobs hours late, so ask for today's rankings right before publishing.
// They must be saved before the issue is. A failure keeps the last good rankings and never stops the issue.
export async function refreshRankings({ saved, start, cancel, sleep = wait, tries = 12 }) {
  try {
    if (await saved()) return "Today's rankings were already saved.";
    await start();
    for (let i = 0; i < tries; i++) {
      await sleep(5000);
      if (await saved()) return "Saved today's rankings.";
    }
    // A late finish would change the page while the email job is checking it.
    await cancel();
    return "NOTE: today's rankings didn't arrive in time. The issue uses the last good ones.";
  } catch (error) {
    return "NOTE: the rankings check failed, so the issue uses the last good ones. " + error.message.split("\n")[0];
  }
}
const rankingsJob = today => ({
  saved: () => {
    git("fetch", "origin", "main");
    return git("ls-tree", "--name-only", "origin/main", `data/leaderboards/${today}.json`) !== "";
  },
  start: () => run("gh", "api", "-X", "POST", `repos/${repo}/actions/workflows/leaderboard.yml/dispatches`, "-f", "ref=main"),
  cancel: () => {
    const ids = api("actions/workflows/leaderboard.yml/runs?per_page=5", '.workflow_runs[] | select(.status != "completed") | .id');
    for (const id of ids.split("\n").filter(Boolean)) run("gh", "api", "-X", "POST", `repos/${repo}/actions/runs/${id}/cancel`);
  },
});

async function publish(input) {
  const today = pacific();
  if (git("branch", "--show-current") !== "main" || git("status", "--porcelain")) throw new Error("Publish from a clean copy of main");
  git("fetch", "origin", "main");
  git("merge", "--ff-only", "origin/main");
  if (git("rev-parse", "HEAD") !== git("rev-parse", "origin/main")) throw new Error("This copy has unpublished commits");
  if (pacificMinutes() < 360) throw new Error("Publishing opens at 6 a.m. Pacific");
  const { today: issue, late } = await prepare(input, today);
  const queue = [...late, ...(issue ? [issue] : [])];
  if (!queue.length) return console.log("Nothing to publish.");
  if (issue) {
    console.log(await refreshRankings(rankingsJob(today)));
    git("merge", "--ff-only", "origin/main");
  }
  // Today's issue is the last commit of one push: the email job reads that commit's title.
  for (const e of queue) {
    const file = join("data/editions", e.date + ".json");
    await writeFile(join(root, file), JSON.stringify(e, null, 2) + "\n", { flag: "wx" });
    git("add", "--", file);
    git("commit", "-m", e === issue ? publicationTitle(e) : `Add missed issue No. ${e.edition} for ${e.date}`);
  }
  for (let attempt = 1; ; attempt++) {
    try { git("push", "origin", "HEAD:main"); break; }
    catch (error) {
      if (attempt === 3) throw error;
      // The leaderboard job may have pushed first. If another publisher added the same issue, this stops with a conflict.
      git("fetch", "origin", "main");
      try { git("rebase", "origin/main"); }
      catch { git("rebase", "--abort"); throw new Error("Someone else changed these issues. Nothing was published"); }
    }
  }
  console.log("Published " + queue.map(e => "No. " + e.edition).join(", ") + " as " + git("rev-parse", "--short", "HEAD") + ".");
  if (issue) console.log(pacificMinutes() < 600 ? "The email goes out after 7:05 a.m. Pacific, once the issue is live."
    : "It is past 10 a.m. Pacific, so no email will be sent.");
}

// Turns what GitHub knows into one verdict. The email job checks the live page before it sends.
export function verdict({ onMain, deploy, tag, job }) {
  const website = !onMain ? "MISSING, not published" : tag || deploy === "success" ? "ok" : "PROBLEM, deployment is " + deploy;
  const email = tag && job === "success" ? "ok" : tag ? "PROBLEM, check Resend before doing anything. The job is " + job
    : ["queued", "in_progress", "waiting", "pending"].includes(job) ? "waiting, the job is running" : "NOT SENT, the job is " + job;
  return { website, email, ok: website === "ok" && email === "ok" };
}
function status(date) {
  git("fetch", "origin", "main");
  const onMain = git("ls-tree", "--name-only", "origin/main", `data/editions/${date}.json`) !== "";
  const tag = api(`git/matching-refs/tags/newsletter/${date}`, ".[].ref") !== "";
  const deploy = onMain ? api("commits/main/status", ".state") : "none";
  const runs = api("actions/workflows/newsletter.yml/runs?event=push&per_page=20",
    `[.workflow_runs[] | select((.display_title | startswith("Publish The Daily Prompt")) and (.display_title | endswith(" for ${date}")))][0] | select(. != null) | "\\(.id) \\(.conclusion // .status)"`);
  const [id, job = "missing"] = runs.split(" ");
  const result = verdict({ onMain, deploy, tag, job });
  console.log(`${date}\nWebsite: ${result.website}\nEmail: ${result.email}${id ? `\nEmail job: ${id}` : ""}`);
  if (!result.ok) process.exitCode = 1;
}

async function main() {
  const [command, input, date] = process.argv.slice(2).filter(a => a !== "--contacts-ok");
  if (command === "--needed") console.log(neededDates(pacific(), (await readdir(folder)).filter(isIssue).map(n => n.slice(0, 10))).join("\n"));
  else if (command === "--check" && input) {
    const { today, done } = await prepare(input, date ?? pacific());
    if (!today && !done) process.exitCode = 1;
  }
  else if (command === "--publish" && input) await publish(input);
  else if (command === "--status") status(input ?? pacific());
  else throw new Error("Use --needed, --check <folder>, --publish <folder> or --status");
}
if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  try { await main(); } catch (error) { console.error(error.message); process.exitCode = 1; }
}
