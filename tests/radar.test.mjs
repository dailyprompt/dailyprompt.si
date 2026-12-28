import test from "node:test";
import assert from "node:assert/strict";
import { mkdtempSync, readFileSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { execFileSync } from "node:child_process";
import { radarLine } from "../scripts/radar.mjs";
import { digest } from "../scripts/newsletter-email.mjs";

const release = company => ({ company, title: "A release", url: "https://example.com", released: "2026-12-20" });
function folder(days) {
  const dir = mkdtempSync(join(tmpdir(), "radar-"));
  for (const [date, data] of Object.entries(days)) writeFileSync(join(dir, date + ".json"), typeof data === "string" ? data : JSON.stringify({ date, releases: data.map(release) }));
  return dir;
}
test("the email line names frontier companies in order and counts every release", () => {
  const dir = folder({ "2026-12-22": ["Exa", "OpenAI", "Anthropic", "OpenAI"], "2026-12-23": ["Google"], "2026-12-25": ["Exa"] });
  assert.deepEqual(radarLine("2026-12-22", dir), { intro: "New from Anthropic and OpenAI.", link: "See all 4 releases", path: "/radar/2026-12-22" });
  assert.equal(radarLine("2026-12-23", dir).link, "See the release");
  assert.equal(radarLine("2026-12-25", dir).link, "See all 6 releases");
});
test("no line without a frontier release, a page or a readable file", () => {
  const dir = folder({ "2026-12-22": ["Exa"], "2026-12-23": "{", "2026-12-24": [] });
  for (const day of ["2026-12-21", "2026-12-22", "2026-12-23", "2026-12-24"]) assert.equal(radarLine(day, dir), null);
});
test("the email carries the line once, and nothing when there is none", () => {
  const issue = JSON.parse(readFileSync("data/editions/2026-12-24.json", "utf8"));
  const line = { intro: "New from OpenAI.", link: "See all 4 releases", path: "/radar/2026-12-24" };
  const sent = digest(issue, issue.date, "Address", undefined, line);
  assert.equal(sent.html.split("https://dailyprompt.si/radar/2026-12-24").length, 2);
  assert(sent.text.includes("Release Radar: New from OpenAI. See all 4 releases (https://dailyprompt.si/radar/2026-12-24)"));
  assert(!digest(issue, issue.date, "Address", undefined, null).html.includes("/radar/"));
});
test("every published Release Radar file passes its check", () => {
  execFileSync("node", ["scripts/check-radar.mjs"]);
});
