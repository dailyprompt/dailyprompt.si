import test from "node:test";
import assert from "node:assert/strict";
import { readFile, readdir } from "node:fs/promises";
import { neededDates, plan, privacyProblems, refreshRankings, verdict } from "../scripts/publish-issue.mjs";

const doc = JSON.parse(await readFile(new URL("fixtures/weekday.json", import.meta.url), "utf8"));
const issue = (date, edition, extra) => ({ ...structuredClone(doc), date, edition, ...extra });
const site = [{ date: "2026-12-22", edition: 62 }];

test("a missed day is added late and never holds up today's issue", () => {
  const both = plan({ "2026-12-23": issue("2026-12-23", 63), "2026-12-24": issue("2026-12-24", 64) }, site, "2026-12-24");
  assert.equal(both.today.edition, 64);
  assert.deepEqual(both.late.map(e => e.edition), [63]);
  assert.equal(plan({ "2026-12-24": issue("2026-12-24", 64) }, site, "2026-12-24").today.edition, 64);
  const after = [...site, { date: "2026-12-24", edition: 64 }];
  assert.equal(plan({ "2026-12-23": issue("2026-12-23", 63) }, after, "2026-12-28").late[0].edition, 63);
});

test("a bad older issue is held on its own", () => {
  const result = plan({ "2026-12-23": issue("2026-12-23", 63, { prompt: null }), "2026-12-24": issue("2026-12-24", 64) }, site, "2026-12-24");
  assert.equal(result.today.edition, 64);
  assert.equal(result.held[0].date, "2026-12-23");
});

test("wrong dates, numbers and repeats are not published", () => {
  for (const [key, saved] of [
    ["2026-12-24", issue("2026-12-23", 63)], ["2026-12-24", issue("2026-12-24", 62)],
    ["2026-12-26", issue("2026-12-26", 65)], ["2026-12-28", issue("2026-12-28", 65)],
  ]) {
    const result = plan({ [key]: saved }, site, "2026-12-24");
    assert.equal(result.today, null);
    assert.equal(result.held.length, 1);
  }
  const again = plan({ "2026-12-22": issue("2026-12-22", 62) }, site, "2026-12-22");
  assert.equal(again.today, null);
  assert.equal(again.held.length, 0);
});

test("needed dates are recent weekdays that are not on the website", () => {
  assert.deepEqual(neededDates("2026-12-28", ["2026-12-01", "2026-12-18", "2026-12-21", "2026-12-22", "2026-12-24"]),
    ["2026-12-23", "2026-12-25", "2026-12-28"]);
});

test("privacy checks accept every published issue and ordinary wording", async () => {
  const folder = new URL("../data/editions/", import.meta.url);
  for (const name of (await readdir(folder)).filter(n => /^\d{4}-\d\d-\d\d\.json$/.test(n)))
    assert.deepEqual(privacyProblems(JSON.parse(await readFile(new URL(name, folder), "utf8")), [], true)
      .filter(p => !p.startsWith("broken text")), [], name);
  for (const fine of ["Never share a password with a chatbot", "https://claude.ai/download", "https://claude.ai/public/artifacts/example",
    "https://chatgpt.com/pricing", "$1,200 for 1,000,000 tokens", "https://example.com/story-2026-12-23-1234567890"])
    assert.deepEqual(privacyProblems({ x: fine }), [], fine);
});

test("privacy checks stop private details without repeating them", () => {
  for (const bad of ["Write to someone@example.com", "Call (415) 555-0134", "123-45-6789", "4111 1111 1111 1111",
    "sk-" + "a".repeat(24), "/Users/someone/notes", "https://claude.ai/chat/abc", "https://chatgpt.com/c/abc",
    "http://localhost:3000", "https://example.com/?access_token=abc", "https://user:pass@example.com"]) {
    const found = privacyProblems({ list: [{ text: bad }] });
    assert.ok(found.length >= 1, bad);
    assert.ok(found.every(f => !f.includes(bad)));
  }
  assert.equal(privacyProblems(["Seen by Placeholder today"], ["placeholder"]).length, 1);
  assert.equal(privacyProblems(["Placeholders"], ["Placeholder", " "]).length, 0);
});

test("the morning verdict needs a live page and a sent email", () => {
  const good = { onMain: true, deploy: "success", tag: true, job: "success" };
  assert.equal(verdict(good).ok, true);
  for (const change of [{ onMain: false, tag: false, job: "missing" }, { deploy: "failure", tag: false },
    { tag: false }, { job: "failure" }, { tag: false, job: "in_progress" }]) assert.equal(verdict({ ...good, ...change }).ok, false);
});

test("rankings are refreshed once before publishing, and a failure never stops the issue", async () => {
  const attempt = async (arrivesAt, extra = {}) => {
    let looks = 0;
    const done = [];
    const message = await refreshRankings({ saved: () => looks++ >= arrivesAt, start: () => done.push("start"),
      cancel: () => done.push("cancel"), sleep: async () => {}, tries: 3, ...extra });
    return [message, done];
  };
  assert.deepEqual(await attempt(0), ["Today's rankings were already saved.", []]);
  assert.deepEqual(await attempt(2), ["Saved today's rankings.", ["start"]]);
  const late = await attempt(99);
  assert.match(late[0], /last good/);
  assert.deepEqual(late[1], ["start", "cancel"]);
  assert.match((await attempt(99, { start: () => { throw new Error("Refused"); } }))[0], /last good ones. Refused/);
  assert.match((await attempt(99, { cancel: () => { throw new Error("Refused"); } }))[0], /last good/);
});
