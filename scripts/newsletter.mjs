// Preview offline: node scripts/newsletter.mjs --preview 2026-12-16 > sample.html
// Delivery requires a publication or scheduled Actions job on main and the enable switch.
// An existing draft or tag without a sent/queued Broadcast needs manual review in
// Resend. Never delete a claim or retry an ambiguous send automatically.
import { readFile, readdir } from "node:fs/promises";
import { pathToFileURL } from "node:url";
import { setTimeout as wait } from "node:timers/promises";
import { boardFor } from "./leaderboard.mjs";
import { requiredSections } from "./edition-layout.mjs";
import { importEdition } from "./import-archive.mjs";
import { digest, origin } from "./newsletter-email.mjs";

const repo = "dailyprompt/dailyprompt.si";
const api = "https://api.resend.com";
const opening = 7 * 60 + 5; // 7:05 a.m. Pacific
const cutoff = 10 * 60;
const uuid = /^[a-f0-9]{8}-(?:[a-f0-9]{4}-){3}[a-f0-9]{12}$/i;
const dateFormat = new Intl.DateTimeFormat("en-US", {
  timeZone: "America/Los_Angeles",
  day: "2-digit",
  month: "2-digit",
  year: "numeric",
  weekday: "short",
  hour: "2-digit",
  minute: "2-digit",
  hourCycle: "h23",
});
function pacific(now) {
  const { year, month, day, weekday, hour, minute } = Object.fromEntries(
    dateFormat.formatToParts(now).map((p) => [p.type, p.value]),
  );
  const workday = !["Sat", "Sun"].includes(weekday);
  const minutes = Number(hour) * 60 + Number(minute);
  return {
    date: `${year}-${month}-${day}`,
    minutes, workday,
    inWindow: workday && minutes >= opening && minutes < cutoff,
  };
}

function requireOk(ok, why) {
  if (!ok) throw new Error(why);
}

async function loadIssue(date) {
  requireOk(/^\d{4}-\d{2}-\d{2}$/.test(date), "Use a YYYY-MM-DD issue date.");
  try {
    const raw = await readFile(new URL(`../data/editions/${date}.json`, import.meta.url), "utf8");
    return JSON.parse(raw);
  } catch (error) {
    if (error.code === "ENOENT") return null;
    throw new Error("Unreadable local edition.");
  }
}

async function request(fetcher, url, options = {}) {
  try {
    return await fetcher(url, { redirect: "error", signal: AbortSignal.timeout(15_000), ...options });
  } catch {
    throw new Error(
      "Request failed. Check the live edition, delivery tag and Resend before any manual send.",
    );
  }
}

async function published(fetcher, date, number) {
  const url = `${origin}/editions/${date}`;
  const res = await request(fetcher, url, { headers: { "Cache-Control": "no-cache" } });
  if (!res.ok || !res.headers.get("content-type")?.includes("text/html")) return false;
  const page = await res.text();
  const board = boardFor(date);
  if (board && (!page.includes(` data-rankings="${board.checked}"`) || !page.includes('id="leaderboard"'))) return false;
  return (
    page.includes(` data-edition="${date}:${number}"`) && page.includes(`<link rel="canonical" href="${url}"`)
  );
}

function resendClient(fetcher, token) {
  return async (path, data) => {
    const response = await request(fetcher, api + path, {
      method: data ? "POST" : "GET",
      headers: { Authorization: "Bearer " + token, "Content-Type": "application/json", "User-Agent": "daily-prompt/1.0" },
      body: data ? JSON.stringify(data) : undefined,
    });
    requireOk(response.ok, `Resend returned HTTP ${response.status}. Review the Broadcasts dashboard.`);
    return response.json();
  };
}

async function findRecord(resend, path, match) {
  let after = "";
  do {
    const page = await resend(path + "?limit=100" + (after ? "&after=" + after : ""));
    requireOk(
      Array.isArray(page.data) && typeof page.has_more === "boolean",
      "Invalid Resend list response.",
    );
    const item = page.data.find(match);
    if (item) return item;
    if (!page.has_more) return null;
    const next = page.data.at(-1)?.id;
    requireOk(uuid.test(next) && next !== after, "Invalid Resend pagination cursor.");
    after = next;
    await wait(200);
  } while (after);
}

async function claimDate(fetcher, env, date) {
  // GitHub creates a ref only if it doesn't already exist. No forced updates.
  // Resend Broadcasts do not document the transactional API's idempotency header.
  const ref = "refs/tags/newsletter/" + date;
  const response = await request(fetcher, `https://api.github.com/repos/${repo}/git/refs`, {
    method: "POST",
    headers: {
      Accept: "application/vnd.github+json",
      Authorization: "Bearer " + env.GITHUB_TOKEN,
      "Content-Type": "application/json",
      "X-GitHub-Api-Version": "2026-03-10",
    },
    body: JSON.stringify({ ref, sha: env.GITHUB_SHA }),
  });
  requireOk(
    response.status === 201 && (await response.json()).ref === ref,
    "Delivery already claimed or GitHub refused the date tag. Inspect Resend before intervening.",
  );
}

async function verifiedDraft(resend, message, segment, from, issue) {
  const { date } = issue;
  const draft = await resend("/broadcasts", { ...message, from, segment_id: segment, send: false });
  requireOk(uuid.test(draft.id), "Unexpected draft response.");
  const route = "/broadcasts/" + draft.id;
  const saved = await resend(route);
  requireOk(saved.id === draft.id && saved.segment_id === segment, "Draft recipient segment mismatch.");
  requireOk(saved.status === "draft" && !saved.scheduled_at && !saved.sent_at, "Unexpected draft status.");
  requireOk(saved.name === message.name && saved.subject === message.subject, "Draft title mismatch.");
  requireOk(saved.html?.includes(`${origin}/editions/${date}`), "Draft issue link missing.");
  const body = saved.html.replaceAll("&#39;", "'");
  requireOk(requiredSections(issue).every(title => body.includes(title)),
    "Draft is missing full issue sections.");
  if (message.html.includes("#leaderboard")) {
    requireOk(["The AI Leaderboard", "Language models", "Image generation", "Video generation", "#leaderboard"]
      .every(label => saved.html.includes(label)), "Draft is missing the AI Leaderboard.");
  }
  requireOk(saved.html.includes("{{{RESEND_UNSUBSCRIBE_URL}}}"), "Draft unsubscribe link missing.");
  return draft.id;
}

// A manual launch check can create a clearly marked, unsent preview. It has no
// send or date-claim path. Keep preview names separate from scheduled mail.
export async function checkConnection({ env = process.env, fetcher = fetch } = {}) {
  requireOk(env.GITHUB_EVENT_NAME === "workflow_dispatch" && env.GITHUB_REF === "refs/heads/main"
    && env.GITHUB_REPOSITORY === repo, "Check only from the main workflow.");
  const segment = env.RESEND_SEGMENT_ID?.trim();
  const from = env.NEWSLETTER_FROM?.trim();
  requireOk(uuid.test(segment) && from && env.RESEND_API_KEY?.trim() && env.NEWSLETTER_POSTAL_ADDRESS?.trim(),
    "Check the four newsletter secrets.");
  const files = await readdir(new URL("../data/editions/", import.meta.url));
  const date = files.filter(name => /^\d{4}-\d\d-\d\d\.json$/.test(name)).sort().at(-1)?.slice(0, 10);
  const issue = await loadIssue(date);
  requireOk(await published(fetcher, date, issue.edition), "Latest issue is not live.");
  const resend = resendClient(fetcher, env.RESEND_API_KEY.trim());
  await findRecord(resend, "/broadcasts", () => true);
  await findRecord(resend, `/segments/${segment}/contacts`, () => true);
  const message = digest(issue, date, env.NEWSLETTER_POSTAL_ADDRESS);
  message.name = "Unsent connection check · " + date + " · " + env.GITHUB_RUN_ID;
  message.subject = "[Preview] " + message.subject;
  await verifiedDraft(resend, message, segment, from, issue);
  return "Verified the full edition, segment, saved preview, and unsubscribe link. No email sent.";
}

// One-time test on this branch only: the sample issue, marked as a test, to the segment while it has
// exactly one subscriber. Its own name and no date claim, so it can't affect a morning delivery.
export async function sendTest({ env = process.env, fetcher = fetch, sleep = wait } = {}) {
  requireOk(env.GITHUB_EVENT_NAME === "workflow_dispatch" && env.GITHUB_REPOSITORY === repo, "Send tests only from the workflow.");
  const segment = env.RESEND_SEGMENT_ID?.trim(), from = env.NEWSLETTER_FROM?.trim();
  requireOk(uuid.test(segment) && from && env.RESEND_API_KEY?.trim() && env.NEWSLETTER_POSTAL_ADDRESS?.trim(), "Check the four newsletter secrets.");
  const issue = importEdition(JSON.parse(await readFile(new URL("../tests/fixtures/weekday.json", import.meta.url), "utf8")));
  const resend = resendClient(fetcher, env.RESEND_API_KEY.trim());
  const contacts = await resend(`/segments/${segment}/contacts?limit=100`);
  requireOk(Array.isArray(contacts.data) && contacts.has_more === false, "Invalid Resend list response.");
  const active = contacts.data.filter(c => c.unsubscribed === false).length;
  requireOk(active === 1, `Expected one subscriber, found ${active}. Nothing sent.`);
  const message = digest(issue, issue.date, env.NEWSLETTER_POSTAL_ADDRESS);
  message.name = "Test email · " + issue.date + " · " + env.GITHUB_RUN_ID;
  message.subject = "[TEST] " + message.subject;
  requireOk(!(await findRecord(resend, "/broadcasts", x => x.name === message.name)), "This test was already sent.");
  const id = await verifiedDraft(resend, message, segment, from, issue);
  const result = await resend("/broadcasts/" + id + "/send", {});
  requireOk(result.id === id, "Check the test in Resend.");
  let status = "unknown";
  for (let i = 0; i < 12 && status !== "sent"; i++) {
    await sleep(5000);
    status = (await resend("/broadcasts/" + id)).status;
  }
  return "Test accepted by Resend for one subscriber. Status: " + status;
}

export async function deliver({
  env = process.env,
  clock = () => new Date(),
  load = loadIssue,
  fetcher = fetch,
  sleep = wait,
} = {}) {
  if (env.NEWSLETTER_ENABLED !== "true") return "Disabled";
  const publication = env.GITHUB_EVENT_NAME === "push";
  requireOk(
    env.GITHUB_ACTIONS === "true" &&
      (publication || env.GITHUB_EVENT_NAME === "schedule") &&
      env.GITHUB_REF === "refs/heads/main" &&
      env.GITHUB_REPOSITORY === repo &&
      /^[a-f0-9]{40}$/.test(env.GITHUB_SHA),
    "Delivery is restricted to the main publication and scheduled workflows.",
  );
  const start = clock();
  const { date, minutes, workday, inWindow } = pacific(start);
  // A delayed final backup can report a missed delivery, but may never send.
  const audit = !publication && workday && minutes >= cutoff && env.LAST_CHECK === "true";
  if (publication) {
    if (!workday || minutes < 6 * 60 || minutes >= cutoff) return "Outside publication hours";
  } else if (!inWindow && !audit) {
    return "Outside the Pacific weekday delivery window. No send attempted.";
  }
  const segment = env.RESEND_SEGMENT_ID?.trim();
  const from = env.NEWSLETTER_FROM?.trim();
  const email = from?.match(/^[^<>\r\n]+ <([^<>\r\n]+)>$/)?.[1] ?? from;
  requireOk(
    uuid.test(segment) &&
      env.RESEND_API_KEY?.trim() &&
      env.GITHUB_TOKEN?.trim() &&
      env.NEWSLETTER_POSTAL_ADDRESS?.trim() &&
      /^[a-z0-9._+-]+@(?:[a-z0-9-]+\.)?dailyprompt\.si$/i.test(email),
    "Check the mailing secrets, verified sender and dedicated Resend segment.",
  );
  const issue = await load(date);
  if (issue?.date !== date) return pending(env);
  if (publication) {
    if (env.PUBLICATION_TITLE?.trim() !== `Publish The Daily Prompt No. ${issue.edition} for ${date}`) {
      return "Skipping an unrelated edition change";
    }
    if (minutes < opening) {
      await sleep((opening - minutes) * 60000 - start.getUTCSeconds() * 1000 - start.getUTCMilliseconds());
    }
  }
  const message = digest(issue, date, env.NEWSLETTER_POSTAL_ADDRESS);
  // Vercel deploys asynchronously after the same push. Poll only the public page.
  for (let attempt = 0; !(await published(fetcher, date, issue.edition)); attempt++) {
    if (!publication) return pending(env);
    // Fail visibly, so the morning check can run this job again.
    requireOk(attempt < 20, "The issue is not live after five minutes. No email sent.");
    await sleep(15000);
  }

  const resend = resendClient(fetcher, env.RESEND_API_KEY.trim());
  const prior = await findRecord(resend, "/broadcasts", (x) => x.name === message.name);
  if (prior) {
    requireOk(
      prior.segment_id === segment && ["queued", "scheduled", "sent"].includes(prior.status),
      "An earlier Broadcast needs manual review. No automatic resend.",
    );
    return "Already scheduled or sent";
  }
  const active = await findRecord(resend, `/segments/${segment}/contacts`, (x) => x.unsubscribed === false);
  if (!active) return "No subscribed contacts in the newsletter segment";
  const ready = pacific(clock());
  requireOk(!audit && ready.date === date && ready.inWindow,
    "No delivery found before the morning cutoff. Check Resend. No send attempted.");

  // Create without sending and verify the provider's actual segment before dispatch.
  const draftId = await verifiedDraft(resend, message, segment, from, issue);

  const latest = pacific(clock());
  requireOk(latest.date === date && latest.inWindow, "Delivery window closed before dispatch.");
  await claimDate(fetcher, env, date);
  const result = await resend("/broadcasts/" + draftId + "/send", {});
  requireOk(result.id === draftId, "Check the delivery status in Resend before proceeding.");
  return "Resend accepted the morning broadcast";
}

function pending(env) {
  requireOk(
    env.LAST_CHECK !== "true",
    "Morning issue missing or not live at the last check. Inspect the import and production deployment.",
  );
  return "Waiting for today's publication";
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  try {
    const [, , command, date] = process.argv;
    if (command === "--preview") {
      const local = await loadIssue(date);
      console.log(digest(local, date, "Preview only · address added on delivery").html);
    } else if (command === "--send" && !date) {
      console.log(await deliver());
    } else if (command === "--test-send" && !date) {
      console.log(await sendTest());
    } else if (command === "--check" && !date) {
      console.log(await checkConnection());
    } else {
      throw new Error("Use --preview YYYY-MM-DD for an offline draft.");
    }
  } catch (error) {
    console.error(
      error.constructor === Error
        ? error.message
        : "Invalid response or malformed edition. Check the workflow.",
    );
    process.exitCode = 1;
  }
}
