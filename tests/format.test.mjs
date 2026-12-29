// The December 2026 layout ("format": 2), from saved document to website record and email.
import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { importEdition } from "../scripts/import-archive.mjs";
import { boardTitle, orderedSections } from "../scripts/edition-layout.mjs";
import { whatMoved } from "../scripts/leaderboard.mjs";
import { digest } from "../scripts/newsletter-email.mjs";

const read = async name => JSON.parse(await readFile(new URL("fixtures/" + name + ".json", import.meta.url), "utf8"));
const weekday = await read("weekday"), friday = await read("friday");
const names = record => orderedSections(record.sections, record.format).map(p => p.name);
const board = {
  line: "Ranked by people’s votes on Arena.", sources: [{ name: "Arena", url: "https://arena.ai/leaderboard" }], how: [],
  checked: "2026-12-23", moved: "Example (Maker) entered the video chart at No. 2.",
  groups: [{ title: "Video generation", date: "2026-12-22", source: "Arena updated Dec 22", url: "https://arena.ai/leaderboard/video/text-to-video",
    models: [{ name: "Example", maker: "Maker", rank: 1, score: "1,400", movement: "" }] }],
};
const mail = record => digest(record, record.date, "Example sender address", board);
const daily = ["Tools worth trying", "Price and plan changes", "Top 3 skills", "Prompt codes", "Today's prompt", "What everyday people are doing"];

test("weekday and Friday issues follow the approved order", () => {
  assert.deepEqual(names(importEdition(weekday)), ["Top news", boardTitle, ...daily]);
  assert.deepEqual(names(importEdition(friday)), ["Top news", boardTitle, "Week in review", ...daily,
    "Side hustle desk", "Thought leaders", "How others stay current"]);
  const quiet = importEdition({ ...weekday, price_changes: [] });
  assert.ok(!names(quiet).includes("Price and plan changes"));
  mail(quiet);
});

test("In practice notes, brief links and the prompt reach the record and both email versions", () => {
  for (const doc of [weekday, friday]) {
    const record = importEdition({ data: doc });
    const { html, text } = mail(record);
    const shown = html.replace(/<[^>]+>/g, " ").replaceAll("&#39;", "'").replaceAll("&quot;", '"').replaceAll("&amp;", "&").replace(/\s+/g, " ");
    const plain = text.replace(/\s+/g, " ");
    const wanted = [...doc.top_news.map(s => s.for_you), ...doc.skills.map(s => s.for_you), ...doc.top_news.map(s => s.summary),
      ...doc.tools.map(t => t.name), ...doc.brief.map(b => b.text ?? b), doc.prompt.text, ...doc.prompt_codes.map(c => c.try), board.moved];
    for (const value of wanted) for (const output of [shown, plain])
      assert.ok(output.includes(value.replace(/\s+/g, " ").trim()), "Missing: " + value.slice(0, 60));
    for (const item of doc.brief) if (item.url) assert.ok(html.includes(item.url) && text.includes(item.url));
    for (const output of [shown, plain]) assert.ok(output.includes("Arena updated Dec 22"));
    assert.equal(plain.match(/In practice:/g).length, doc.top_news.length + doc.skills.length);
    assert.doesNotMatch(plain, /For you:|Poll of the day|Try this today/);
    assert.ok(Buffer.byteLength(html) < 85000);
    assert.deepEqual(record.brief, doc.brief.map(b => b.text ?? b));
  }
});

test("only launches feed the tools directory", () => {
  assert.deepEqual(importEdition(friday).new_tools.map(t => t.name), friday.tools.filter(t => t.launched).map(t => t.name));
});

test("incomplete, oversized or outdated documents are refused", () => {
  const { prompt, ...rest } = weekday;
  assert.ok(prompt);
  for (const doc of [
    rest,
    { ...weekday, tools: [...weekday.tools, { ...weekday.tools[0], name: "Sixth" }] },
    { ...weekday, tools: [weekday.tools[0], weekday.tools[0]] },
    { ...weekday, prompt_codes: weekday.prompt_codes.slice(1) },
    { ...weekday, poll: friday.stay_current },
    { ...weekday, side_hustle: friday.side_hustle },
    { ...friday, week_review: undefined },
    { ...weekday, format: 3 },
    { ...weekday, top_news: weekday.top_news.map(s => ({ ...s, for_you: "" })) },
    { ...weekday, brief: [{ text: "No link" }, ...weekday.brief.slice(1)] },
    { ...weekday, price_changes: [{ ...weekday.price_changes[0], url: "javascript:alert(1)" }] },
  ]) assert.throws(() => importEdition(doc));
});

test("What moved names new entries and climbs, and stays silent when the order holds", () => {
  const model = (name, rank, movement) => ({ name, maker: "Maker · High", rank, score: "1", movement });
  assert.equal(whatMoved([{ chart: "video", models: [model("A", 1, "↑ 1"), model("B", 2, "↓ 1"), model("C", 3, "New")] }]),
    "C (Maker) entered the video chart at No. 3. A (Maker) rose to No. 1 in the video chart.");
  assert.equal(whatMoved([{ chart: "video", models: [model("A", 1, "")] }]), "");
});
