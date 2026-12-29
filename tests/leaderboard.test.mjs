import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { boardFor, categories, mergeRankings, rankings, selectBoard, validateBoard } from "../scripts/leaderboard.mjs";
import { digest } from "../scripts/newsletter-email.mjs";

const load = path => JSON.parse(readFileSync(new URL("../data/" + path, import.meta.url)));
const seed = load("leaderboards/2026-12-21.json");
const today = "2026-12-22";
const saved = selectBoard(today, ["2026-12-21.json"], () => seed);

test("late checks update the home page without changing a sent issue, weekends included", () => {
  const late = structuredClone(seed);
  late.checked = today;
  late.afterPublication = true;
  late.text.models[0].name = seed.text.models[1].name;
  late.text.models[1].name = seed.text.models[0].name;
  late.text.models[0].maker = seed.text.models[1].maker;
  late.text.models[1].maker = seed.text.models[0].maker;
  late.text.models[2].name = "New model";
  const records = { "2026-12-21.json": seed, "2026-12-22.json": validateBoard(late) };
  const read = date => selectBoard(date, Object.keys(records), f => records[f]);
  assert.equal(read("2026-12-18"), null);
  assert.deepEqual(read(today), saved);
  assert.equal(read().checked, today);
  assert.equal(read("2026-12-23").checked, today);
  assert.deepEqual(read().groups[0].models.map(m => m.movement), ["↑ 1", "↓ 1", "New"]);
  records["2026-12-26.json"] = { ...seed, checked: "2026-12-26" };
  assert.equal(read().checked, "2026-12-26");
  assert.equal(read("2026-12-25").checked, today);
});

test("both email formats preserve the approved order, all nine results and the Friday review", () => {
  for (const date of ["2026-12-21", "2026-12-18"]) {
    const issue = load("editions/" + date + ".json");
    const msg = digest(issue, date, "Preview", saved);
    const order = ["Top news", ...(issue.review ? ["Week in review"] : []), "The AI Leaderboard",
      "New tools radar", "Top 3 bots", "Top 3 skills", "Prompt codes", "Try this today",
      "What everyday people are doing", "Side hustle desk", "Thought leaders", "Poll of the day",
      "How others stay current", "Sources"];
    for (const output of [msg.html, msg.text]) {
      let position = -1;
      for (const title of order) {
        const next = output.toLowerCase().indexOf(title.toLowerCase(), position + 1);
        assert.ok(next > position, "missing or out of order: " + title);
        position = next;
      }
      for (const { key, url } of categories) {
        assert.ok(output.includes(url));
        for (const model of seed[key].models) assert.ok(output.includes(model.name.split(" (")[0]));
      }
      assert.ok(output.includes(date + "#leaderboard"));
      assert.ok(output.includes("CC BY 4.0"));
    }
    assert.ok(Buffer.byteLength(msg.html) < 85000);
  }
});

test("the new sources start with their first snapshot and never compare with Arena", () => {
  const current = load("rankings/2026-12-29.json");
  const board = selectBoard("2026-12-29", ["2026-12-29.json"], () => current, rankings);
  assert.equal(board.moved, "");
  assert.ok(board.groups.every(g => g.models.every(m => m.movement === "")));
  assert.equal(boardFor("2026-12-28").groups[0].title, "Language models");
  assert.equal(boardFor("2026-12-29").groups[0].title, "Overall");
  const issue = load("editions/2026-12-28.json");
  const message = digest(issue, "2026-12-28", "Preview", board);
  for (const output of [message.html, message.text]) {
    for (const { url, title, source } of board.groups)
      for (const value of [url, title, source]) assert.ok(output.includes(value), value);
    assert.ok(!output.includes("CC BY 4.0") && !output.includes("arena.ai"));
  }
  assert.throws(() => validateBoard({ ...current, overall: { ...current.overall, version: "" } }, rankings));
});

test("a morning reading replaces good charts and keeps the last good list for bad ones", () => {
  const old = load("rankings/2026-12-29.json"), day = "2026-12-30";
  const read = structuredClone(old);
  for (const { key } of rankings) read[key].date = day;
  read.overall.models[0].name = "Claude Opus 5.6 (High)";
  const good = mergeRankings(read, old, day);
  assert.deepEqual(good.notes, []);
  assert.equal(good.board.video.date, day);
  const files = { "2026-12-29.json": old, "2026-12-30.json": good.board };
  assert.equal(selectBoard(day, Object.keys(files), f => files[f], rankings).moved, "");
  for (const change of [
    r => { delete r.image; }, r => { r.image.models.pop(); }, r => { r.image.models[0].score = 90000; },
    r => { r.image.models[0].score = 5; }, r => { r.image.date = "2026-12-20"; }, r => { r.image.date = "2027-01-02"; },
    r => { r.image.models[1].name = r.image.models[0].name + " (Pro)"; },
    r => { r.image.models.forEach((m, i) => { m.name = "Unknown " + i; }); },
  ]) {
    const bad = structuredClone(read);
    change(bad);
    const { board, notes } = mergeRankings(bad, old, day);
    assert.deepEqual(board.image, old.image);
    assert.equal(board.video.date, day);
    assert.equal(notes.length, 1);
  }
  for (const nothing of [null, {}, []]) assert.equal(mergeRankings(nothing, old, day).board, null);
});
