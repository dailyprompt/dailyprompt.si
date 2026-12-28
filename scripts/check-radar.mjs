// Checks every Release Radar file: node scripts/check-radar.mjs
import { readFileSync, readdirSync } from "node:fs";

const dir = new URL("../data/radar/", import.meta.url);
const errors = [];
const seen = new Map();
const day = (s) => /^\d{4}-\d{2}-\d{2}$/.test(s ?? "") && !Number.isNaN(Date.parse(s));
const add = (iso, n) => new Date(Date.parse(iso) + n * 86_400_000).toISOString().slice(0, 10);

for (const file of readdirSync(dir).filter((f) => f.endsWith(".json")).sort()) {
  const fail = (m) => errors.push(`${file}: ${m}`);
  const date = file.slice(0, 10);
  let data;
  try { data = JSON.parse(readFileSync(new URL(file, dir), "utf8")); } catch { fail("is not valid JSON"); continue; }
  const weekday = new Date(date).getUTCDay();
  if (!day(date) || data.date !== date) fail("the date does not match the file name");
  if (weekday === 0 || weekday === 6) fail("is dated on a weekend");
  if (!Array.isArray(data.releases)) { fail("has no list of releases"); continue; }
  const items = data.popular ? [...data.releases, data.popular] : data.releases;
  for (const r of items) {
    const name = `"${r.title ?? "untitled"}"`;
    if (!r.company || !r.title) fail(`${name} needs a company and a title`);
    if (!/^https:\/\/\S+$/.test(r.url ?? "")) fail(`${name} needs an https link`);
    if (!r.what !== !r.who) fail(`${name} needs both "what" and "who", or neither`);
    if ((r.title ?? "").length > 80 || (r.what ?? "").length > 180) fail(`${name} is too long`);
    if (!day(r.released)) { fail(`${name} needs a release date`); continue; }
    if (r.released >= date) fail(`${name} is dated on or after the page`);
    if (r.released < add(date, r === data.popular ? -21 : -7)) fail(`${name} is too old`);
    const key = `${r.company}|${r.title}`.toLowerCase();
    if (seen.has(key)) fail(`${name} already ran in ${seen.get(key)}`);
    seen.set(key, file);
  }
}
if (errors.length) { console.error(errors.join("\n")); process.exit(1); }
console.log(`Release Radar: ${seen.size} releases checked, no problems.`);
