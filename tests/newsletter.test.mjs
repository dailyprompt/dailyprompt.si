// All delivery requests are synthetic. Run with node --test tests/newsletter.test.mjs.
import test from "node:test";
import assert from "node:assert/strict";
import { readFile, readdir } from "node:fs/promises";
import { boardFor } from "../scripts/leaderboard.mjs";
import { checkConnection, deliver } from "../scripts/newsletter.mjs";
import { importEdition } from "../scripts/import-archive.mjs";
import { publicationTitle } from "../scripts/publish-issue.mjs";
import { digest, origin } from "../scripts/newsletter-email.mjs";

const day = "2026-12-16",
  time = "2026-12-16T15:05:00Z";
const id = "88888888-8888-4888-8888-888888888888";
const segment = "11111111-1111-4111-8111-111111111111";
const env = {
  GITHUB_ACTIONS: "true",
  GITHUB_EVENT_NAME: "schedule",
  GITHUB_REF: "refs/heads/main",
  GITHUB_REPOSITORY: "dailyprompt/dailyprompt.si",
  GITHUB_SHA: "b".repeat(40),
  GITHUB_TOKEN: "fake-gh",
  RESEND_API_KEY: "fake-resend",
  RESEND_SEGMENT_ID: segment,
  NEWSLETTER_ENABLED: "true",
  NEWSLETTER_FROM: "The Daily Prompt <daily@send.dailyprompt.si>",
  NEWSLETTER_POSTAL_ADDRESS: "Example sender address",
};
const issue = JSON.parse(await readFile(new URL("../data/editions/" + day + ".json", import.meta.url)));
const page = `<link rel="canonical" href="${origin}/editions/${day}"/><article data-edition="${day}:58">`;

function simulation(settings = {}) {
  const calls = [];
  let now = Date.parse(settings.time ?? time);
  const sleeps = [];
  let saved,
    claims = 0;
  const args = {
    env: { ...env, ...settings.env },
    clock: () => new Date(now),
    sleep: async ms => { sleeps.push(ms); now += ms; },
    load: async (date) => {
      assert.equal(date, settings.expectedDate ?? day);
      return settings.missing ? null : (settings.issue ?? issue);
    },
    fetcher: async (url, opts) => {
      const { hostname, pathname, search } = new URL(url);
      const body = opts.body ? JSON.parse(opts.body) : undefined;
      calls.push({ hostname, pathname, body, auth: opts.headers.Authorization });
      if (hostname === "dailyprompt.si")
        return new Response(settings.page ?? page, {
          status: calls.length <= settings.deployChecks ? 404 : settings.siteStatus ?? 200,
          headers: { "content-type": "text/html; charset=utf-8" },
        });
      if (hostname === "api.github.com") {
        claims++;
        return Response.json({ ref: body.ref }, { status: claims === 1 && !settings.claimed ? 201 : 422 });
      }
      if (hostname !== "api.resend.com") throw Error("Unexpected host");
      if (pathname === "/broadcasts" && !body) {
        if (settings.paged && !search.includes("after=")) {
          return Response.json({ data: [{ id, name: "Unrelated" }], has_more: true });
        }
        return Response.json({
          data: settings.prior
            ? [{ name: "The Daily Prompt · " + day, segment_id: segment, status: settings.prior }]
            : [],
          has_more: false,
        });
      }
      if (pathname === `/segments/${segment}/contacts`)
        return Response.json({
          has_more: false,
          data: settings.empty ? [] : [{ unsubscribed: !!settings.optedOut }],
        });
      if (pathname === "/broadcasts" && body) {
        saved = { ...body, id, status: "draft", ...settings.draft };
        return Response.json({ id });
      }
      if (pathname === `/broadcasts/${id}`) return Response.json(saved);
      if (pathname === `/broadcasts/${id}/send`) {
        if (settings.timeout) throw Error("Lost reply");
        return Response.json({ id });
      }
      return new Response("", { status: 404 });
    },
  };
  return {
    run: () => deliver(args),
    check: () => checkConnection(args),
    calls,
    sleeps,
    posts: () => calls.filter((c) => c.body),
    sends: () => calls.filter((c) => c.pathname.endsWith("/send")),
  };
}

test("manual checks can only create an unsent preview and cannot claim a delivery", async () => {
  const files = await readdir(new URL("../data/editions/", import.meta.url));
  const name = files.filter(x => /^\d{4}-\d\d-\d\d\.json$/.test(x)).sort().at(-1);
  const record = JSON.parse(await readFile(new URL("../data/editions/" + name, import.meta.url)));
  const previewPage = page.replaceAll(day, record.date).replace(":58", ":" + record.edition)
    + `<section id="leaderboard" data-rankings="${boardFor(record.date).checked}">`;
  const s = simulation({ env: { GITHUB_EVENT_NAME: "workflow_dispatch", GITHUB_RUN_ID: "123" }, page: previewPage });
  await assert.rejects(s.run());
  assert.match(await s.check(), /No email sent/);
  assert.equal(s.posts().length, 1);
  assert.equal(s.posts()[0].body.send, false);
  assert.match(s.posts()[0].body.subject, /^\[Preview\]/);
  assert.equal(s.sends().length, 0);
  assert.equal(s.calls.some(c => c.hostname === "api.github.com"), false);
  await assert.rejects(simulation().check());
});

test("issues in the new format are delivered on weekdays and Fridays", async () => {
  for (const name of ["weekday", "friday"]) {
    const record = importEdition(JSON.parse(await readFile(new URL("fixtures/" + name + ".json", import.meta.url))));
    const options = {
      time: record.date + "T14:48:00Z", expectedDate: record.date, issue: record,
      env: { ...push, PUBLICATION_TITLE: publicationTitle(record) },
      page: page.replaceAll(day, record.date).replace(":58", ":" + record.edition)
        + `<section id="leaderboard" data-rankings="${boardFor(record.date)?.checked}">`,
    };
    const s = simulation(options);
    assert.match(await s.run(), /accepted/);
    assert.equal(s.sends().length, 1);
    const cut = simulation({ ...options, draft: { html: "Today's prompt " + origin + "/editions/" + record.date } });
    await assert.rejects(cut.run(), /missing full issue sections/);
    assert.equal(cut.sends().length, 0);
  }
});

test("disabled delivery exits before any request, even without configuration", async () => {
  const s = simulation({ env: { NEWSLETTER_ENABLED: "false", RESEND_API_KEY: "" } });
  assert.equal(await s.run(), "Disabled");
  assert.equal(s.calls.length, 0);
});
test("reject missing secrets, foreign repos, manual events and other branches", async () => {
  for (const change of [
    { env: { RESEND_API_KEY: "" } },
    { env: { RESEND_SEGMENT_ID: "all" } },
    { env: { NEWSLETTER_POSTAL_ADDRESS: "" } },
    { env: { NEWSLETTER_FROM: "bad@example.com" } },
    { env: { GITHUB_REF: "refs/heads/test" } },
    { env: { GITHUB_EVENT_NAME: "pull_request" } },
    { env: { GITHUB_REPOSITORY: "someone/fork" } },
  ]) {
    const s = simulation(change);
    await assert.rejects(s.run());
    assert.equal(s.calls.length, 0);
  }
});
const push = {
  GITHUB_EVENT_NAME: "push",
  PUBLICATION_TITLE: "Publish The Daily Prompt No. 58 for " + day,
};
test("the morning publication waits for 7:05 Pacific and the deployed edition", async () => {
  const early = simulation({ env: push, time: day + "T14:50:03.200Z" });
  assert.match(await early.run(), /accepted/);
  assert.deepEqual(early.sleeps, [896800]);
  assert.equal(early.sends().length, 1);
  const late = simulation({ env: push, time: day + "T15:51:00Z", deployChecks: 2 });
  assert.match(await late.run(), /accepted/);
  assert.deepEqual(late.sleeps, [15000, 15000]);
  assert.equal(late.sends().length, 1);
  const slow = simulation({ env: push, siteStatus: 404 });
  await assert.rejects(slow.run(), /not live/);
  assert.equal(slow.sleeps.length, 20);
  assert.equal(slow.posts().length, 0);
  const closed = simulation({ env: push, time: day + "T17:59:56Z", deployChecks: 1 });
  await assert.rejects(closed.run(), /cutoff/);
  assert.equal(closed.posts().length, 0);
});
test("unrelated pushes, weekends, early or late backup checks are harmless", async () => {
  for (const change of [
    { env: { ...push, PUBLICATION_TITLE: "Edit an old issue" } },
    { env: push, time: day + "T18:00:00Z" },
    { env: push, time: "2026-12-19T15:30:00Z" },
    { time: "2026-12-19T15:00:00Z" },
    { time: day + "T19:38:25Z" },
    { time: day + "T18:00:00Z" },
    { time: day + "T14:59:00Z" },
  ]) {
    const s = simulation(change);
    await s.run();
    assert.equal(s.calls.length, 0);
    assert.equal(s.sleeps.length, 0);
  }
});
test("the delayed 12:42 Pacific final check is read-only and flags a real miss", async () => {
  const backup = { env: { LAST_CHECK: "true" }, time: day + "T20:42:18Z" };
  for (const state of [{prior:"sent"}, {prior:"queued"}, {empty:true}]) {
    const s = simulation({ ...backup, ...state });
    assert.match(await s.run(), /Already|No subscribed/);
    assert.equal(s.posts().length, 0);
  }
  const missed = simulation(backup);
  await assert.rejects(missed.run(), /cutoff/);
  assert.equal(missed.posts().length, 0);
});
test("missing, stale, incorrect or unpublished issues are held until the final failure", async () => {
  for (const change of [
    { missing: true },
    { issue: { ...issue, date: "2026-12-15" } },
    { page: page.replace(":58", ":57") },
    { page: page.slice(page.indexOf("<article")) },
    { siteStatus: 404 },
  ]) {
    const a = simulation(change);
    assert.match(await a.run(), /Waiting/);
    const b = simulation({ ...change, env: { LAST_CHECK: "true" } });
    await assert.rejects(b.run(), /last check/);
    assert.equal(a.posts().length + b.posts().length, 0);
  }
  const summer = simulation({ time: "2026-06-15T14:05:00Z", expectedDate: "2026-06-15", missing: true });
  assert.match(await summer.run(), /Waiting/);
});
test("confirmed segment only, draft checked before atomic date claim, then one send", async () => {
  const s = simulation();
  assert.match(await s.run(), /accepted/);
  const [draft, lock, send] = s.posts();
  assert.equal(s.posts().length, 3);
  assert.equal(draft.body.send, false);
  assert.equal(draft.body.segment_id, segment);
  assert.deepEqual(lock.body, { ref: "refs/tags/newsletter/" + day, sha: env.GITHUB_SHA });
  assert.equal(send.pathname, `/broadcasts/${id}/send`);
  assert.equal(s.calls[0].pathname, "/editions/" + day);
  for (const c of s.calls)
    assert.equal(
      c.auth,
      { "api.github.com": "Bearer fake-gh", "api.resend.com": "Bearer fake-resend" }[c.hostname],
    );
});
test("empty segments and Broadcasts from earlier runs never trigger a second delivery", async () => {
  for (const change of [
    { empty: true },
    { optedOut: true },
    { prior: "sent", paged: true },
    { prior: "queued" },
    { prior: "scheduled" },
  ]) {
    const s = simulation(change);
    await s.run();
    assert.equal(s.posts().length, 0);
  }
  for (const change of [
    { prior: "draft" },
    { prior: "canceled" },
    { draft: { status: "sent" } },
    { draft: { segment_id: null } },
    { draft: { segment_id: id } },
    { draft: { html: "Edited" } },
    { claimed: true },
  ]) {
    const s = simulation(change);
    await assert.rejects(s.run());
    assert.equal(s.sends().length, 0);
  }
});
test("a lost send response or simultaneous run cannot trigger a duplicate", async () => {
  const lost = simulation({ timeout: true });
  await assert.rejects(lost.run());
  await assert.rejects(lost.run());
  assert.equal(lost.sends().length, 1);
  const concurrent = simulation();
  const results = await Promise.allSettled([concurrent.run(), concurrent.run()]);
  assert.equal(results.filter((x) => x.status === "fulfilled").length, 1);
  assert.equal(concurrent.sends().length, 1);
});
test("the HTML email uses the paper's fonts with inline fallbacks and stable public files", async () => {
  const { html, text } = digest(issue, day, env.NEWSLETTER_POSTAL_ADDRESS);
  assert.match(html, /UnifrakturMaguntia,[^>]+>The Daily Prompt</);
  assert.match(html, /<h1 style="font-family:'Playfair Display',Georgia,/);
  assert.match(html, /<td style="[^"]*'Libre Baskerville',Georgia,/);
  const urls = Array.from(html.matchAll(/src:url\('([^']+)'\)/g), m => new URL(m[1]));
  assert.equal(urls.length, 4);
  await Promise.all(urls.map(async url => {
    assert.equal(url.origin, origin);
    assert.match(url.pathname, /^\/email-fonts\/[a-z-]+\.woff2$/);
    const file = await readFile(new URL("../public" + url.pathname, import.meta.url));
    assert.equal(file.toString("ascii", 0, 4), "wOF2");
  }));
  assert.doesNotMatch(text, /@font-face|\.woff2/);
});
test("the full email escapes content, omits personal annotations and keeps public prompt examples", () => {
  const copy = structuredClone(issue);
  const article = copy.sections[1][2][1][2][0][2];
  article.push(["p", "you", [["b", "", ["For you"]], "Personal notes"]]);
  article.push(["p", "", ["A test <headline> & a story"]]);
  const msg = digest(copy, day, env.NEWSLETTER_POSTAL_ADDRESS);
  assert.ok(msg.html.includes("&lt;headline&gt; &amp;"));
  for (const output of [msg.html, msg.text]) {
    assert.ok(output.includes("{{{RESEND_UNSUBSCRIBE_URL}}}"));
    assert.ok(output.includes(env.NEWSLETTER_POSTAL_ADDRESS));
    assert.ok(output.includes("Prompt codes"));
    assert.ok(output.includes("/assemblysteps"));
    assert.ok(!output.includes("Personal notes"));
  }
  for (const bad of [
    { edition: 0 },
    { for_you: "data" },
    { top_news: [] },
    { sections: [] },
    { sections: issue.sections.filter(s => s[1] !== "sec" || s[2][0][2][0].trim() !== "Prompt codes") },
    { brief: ["{{{contact.email}}}"] },
  ]) {
    assert.throws(() => digest({ ...issue, ...bad }, day, env.NEWSLETTER_POSTAL_ADDRESS));
  }
});
test("unsafe links, markup and reserved merge tags in the body stop delivery", async () => {
  for (const node of [
    ["a", "", ["Bad"], "javascript:alert(1)"],
    ["script", "", ["bad"]],
    ["p", "", ["{{{RESEND_UNSUBSCRIBE_URL}}}"]],
    ["p", "you", [["b", "", ["Try"]], "Unrecognized personal field"]],
  ]) {
    const copy = structuredClone(issue);
    copy.sections[1][2][1][2][0][2].push(node);
    const s = simulation({ issue: copy });
    await assert.rejects(s.run());
    assert.equal(s.calls.length, 0);
  }
});

test("all public sections, stories and source links survive in HTML and plain text for every issue", async () => {
  const root = new URL("../data/editions/", import.meta.url);
  const files = (await readdir(root)).filter((f) => /^\d{4}-\d\d-\d\d\.json$/.test(f));
  assert.ok(files.length > 0);
  await Promise.all(
    files.map(async (f) => {
      const data = JSON.parse(await readFile(new URL(f, root), "utf8"));
      const msg = digest(data, f.slice(0, 10), "Preview address");
      assert.ok(msg.html.includes(`${origin}/editions/${data.date}`));
      assert.ok(Buffer.byteLength(msg.html) < 85000, "Review message size before delivery");
      assert.doesNotMatch(msg.html, /Read the full edition|Read the week in review/);
      const visible = msg.html.replace(/<[^>]+>/g, " ").replaceAll("&amp;", "&")
        .replaceAll("&lt;", "<").replaceAll("&gt;", ">").replaceAll("&quot;", '"').replaceAll("&#39;", "'")
        .replace(/\s+/g, " ");
      const plain = msg.text.replace(/\s+/g, " ");
      // The email prints the headline in place of the lead story's own title.
      const leadTitle = data.format === 2 ? data.top_news[0].title : null;
      function check(node) {
        if (typeof node === "string") {
          if (node === leadTitle) return;
          const value = node.replace(/\s+/g, " ").trim();
          assert.ok(visible.includes(value) && plain.includes(value), f + " missing public text");
        } else if (node[0] === "a") {
          const url = new URL(node[3]).href;
          assert.ok(msg.html.replaceAll("&amp;", "&").includes('href="' + url + '"'));
          assert.ok(msg.text.includes(url));
        } else {
          node[2].forEach(check);
        }
      }
      data.sections.slice(1).forEach(check);
      for (const output of [visible, plain]) {
        assert.ok(output.includes(data.headline));
        assert.ok(output.includes(data.dek));
        data.brief.forEach(item => assert.ok(output.includes(item)));
      }
    }),
  );
});

test("simulated issue 62 waits for matching live rankings and cannot be sent twice", async () => {
  const date = "2026-12-22";
  const sample = { ...issue, date, edition: 62 };
  const options = {
    time: date + "T14:48:00Z", expectedDate: date, issue: sample,
    env: { ...push, PUBLICATION_TITLE: "Publish The Daily Prompt No. 62 for " + date },
  };
  const shell = page.replaceAll(day, date).replace(":58", ":62");
  const stale = simulation({ ...options, page: shell + '<section id="leaderboard" data-rankings="2026-01-01">' });
  await assert.rejects(stale.run(), /not live/);
  assert.equal(stale.posts().length, 0);
  const ready = simulation({ ...options,
    page: shell + `<section id="leaderboard" data-rankings="${boardFor(date).checked}">`,
  });
  assert.match(await ready.run(), /accepted/);
  assert.equal(ready.sleeps[0], 17 * 60000);
  assert.match(ready.posts()[0].body.text, /The AI Leaderboard/);
  assert.match(ready.posts()[0].body.html, /2026-12-22#leaderboard/);
  await assert.rejects(ready.run(), /claimed/);
  assert.equal(ready.sends().length, 1);
});
