// Turn a saved Daily Prompt document with "format": 2 into the markup blocks that
// import-archive.mjs validates. Every field is plain text. Missing or malformed
// fields stop the import instead of publishing a partial issue.
import assert from "node:assert/strict";

const text = (value, name) => {
  assert(typeof value === "string" && value.trim(), "Missing " + name);
  return value.trim();
};
const list = (value, name, min, max) => {
  assert(Array.isArray(value) && value.length >= min && value.length <= max,
    `Expected ${min === max ? min : min + " to " + max} items in ${name}`);
  return value;
};
const host = url => new URL(url).hostname.replace(/^www\./, "");
const link = (url, label) => ["a", "", [label ? text(label, "source name") : host(url)], text(url, "link")];
const source = (url, label, ...notes) =>
  ["div", "src", [link(url, label), ...notes.filter(Boolean).map(n => ["span", "", [n]])]];
const heading = (title, note) => ["h2", "", note ? [title + " ", ["small", "", [note]]] : [title]];
const section = (title, note, kind, items) => ["section", "sec", [heading(title, note), ["div", kind, items]]];
const p = (value, name) => ["p", "", [text(value, name)]];
const h3 = (value, name) => ["h3", "", [text(value, name)]];
const inPractice = value => ["p", "you", [["b", "", ["In practice:"]], " " + text(value, "In practice note")]];
const facts = rows => ["dl", "dl", rows.filter(([, v]) => v).flatMap(([k, v]) =>
  [["dt", "", [k]], ["dd", "", [text(v, k)]]])];
const shortDay = iso => {
  assert(/^\d{4}-\d\d-\d\d$/.test(iso), "Invalid launch date");
  return new Date(iso + "T12:00Z").toLocaleDateString("en-US", { month: "short", day: "numeric", timeZone: "UTC" });
};

function week(w) {
  assert(w && typeof w === "object", "Missing week in review");
  const grid = [["Trend of the week", w.trend], ["What changed for you", w.for_you], ["Tool of the week", w.tool_of_week],
    ["Skill of the week", w.skill_of_week], ["Side-hustle takeaway", w.side_hustle], ["Hype check", w.hype_check]];
  return ["section", "week", [
    ["span", "kicker", ["Friday · Week in review · " + text(w.week_of, "week")]],
    ["h2", "", [text(w.title, "week title")]],
    ["p", "sum", [text(w.summary, "week summary")]],
    ["div", "", [["span", "kicker", ["Biggest stories"]], ["ol", "", list(w.biggest, "biggest stories", 3, 5).map(s =>
      ["li", "", [h3(s.title, "story title"), p(s.why_it_mattered, "why it mattered"), source(s.url)]])]]],
    ["div", "grid", grid.filter(([, v]) => v).map(([k, v]) => ["div", "", [["b", "", [k]], text(v, k)]])],
    ["div", "", [["span", "kicker", ["Watch next week"]],
      ["ul", "", list(w.watch_next_week, "watch next week", 1, 5).map(x => ["li", "", [text(x, "watch item")]])]]],
  ]];
}

export function documentBlocks(d) {
  assert.equal(d.format, 2, "Unsupported edition format");
  const day = new Date(d.date + "T12:00Z");
  const review = day.getUTCDay() === 5;
  for (const old of ["poll", "try_today", "bots", "new_tools", "sources"])
    assert(!Object.hasOwn(d, old), "Unexpected older field " + old);
  for (const name of ["week_review", "side_hustle", "thought_leaders", "stay_current"])
    assert(review === Object.hasOwn(d, name), name + (review ? " is missing" : " belongs in Friday issues"));

  const tools = list(d.tools, "tools", 1, 5);
  assert.equal(new Set(tools.map(t => text(t.name, "tool name").toLowerCase())).size, tools.length, "Tool listed twice");
  const prices = list(d.price_changes ?? [], "price changes", 0, 5);
  const prompt = d.prompt ?? {};
  const blocks = [
    ["div", "lead", [
      ["div", "", [["span", "kicker", ["Lead story"]], ["h2", "", [text(d.headline, "headline")]], ["p", "dek", [text(d.dek, "dek")]]]],
      ["aside", "brief", [["span", "kicker", ["In 60 seconds"]], ["ul", "", list(d.brief, "brief", 3, 5).map(item =>
        typeof item === "string" ? ["li", "", [text(item, "brief")]]
          : ["li", "", [text(item?.text, "brief"), link(item.url, text(item.source, "brief source"))]])]]],
    ]],
    section("Top news", "", "cols news", list(d.top_news, "top news", 3, 5).map(s => ["article", "story", [
      h3(s.title, "story title"), p(s.summary, "story summary"), inPractice(s.for_you),
      source(s.url, text(s.source, "story source"), s.published)]])),
  ];
  if (review) blocks.push(week(d.week_review));
  blocks.push(section("Tools worth trying", "Apps, agents and launches, each listed once", "card3", tools.map(t => ["div", "card", [
    h3(t.name, "tool name"),
    ["div", "", [...(t.launched ? [["span", "new", ["New " + shortDay(t.launched)]]] : []), ["span", "chip", [text(t.category, "tool category")]]]],
    p(t.what, "tool description"),
    facts([["Best for", t.best_for], ["Price", t.price === "Unknown" ? "" : t.price]]),
    source(t.url)]])));
  if (prices.length) blocks.push(section("Price and plan changes", "Each links to the official notice", "cols", prices.map(c => ["article", "story", [
    h3(c.title, "price change"), p(c.what, "price change details"), source(c.url, text(c.source, "price source"), c.date)]])));
  blocks.push(
    section("Top 3 skills", "Claude and agent skills to know", "card3", list(d.skills, "skills", 3, 3).map((s, i) => ["div", "card", [
      ["span", "num", [String(i + 1)]], h3(s.name, "skill name"),
      ["div", "", [["span", "chip", [text(s.trust, "skill trust")]], ["span", "src", [text(s.repo, "skill repo")]]]],
      p(s.what, "skill description"), inPractice(s.for_you), source(s.url)]])),
    section("Prompt codes", "Three image shorthands to try. Community conventions, not official features", "card3",
      list(d.prompt_codes, "prompt codes", 3, 3).map(c => ["div", "card", [
        h3(c.code, "prompt code"), p(c.what, "prompt code description"),
        ["p", "you", [["b", "", ["Try"]], text(c.try, "prompt code example")]],
        ["span", "src", ["Works in: " + text(c.works_in, "prompt code tools")]], source(c.source_url, "Source")]])),
    ["section", "sec", [heading("Today's prompt", "Copy, paste, fill in the brackets"), ["div", "try", [
      h3(prompt.title, "prompt title"), ["span", "meta", [text(prompt.use, "prompt use")]],
      ["p", "prompt", [text(prompt.text, "prompt text")]],
      ["p", "", [["b", "", ["Why it works:"]], " " + text(prompt.why, "prompt reason")]]]]]],
    section("What everyday people are doing", "", "cols", list(d.everyday, "everyday", 1, 3).map(s => ["article", "story", [
      h3(s.title, "everyday title"), p(s.summary, "everyday summary"), source(s.url)]])),
  );
  if (review) blocks.push(
    section("Side hustle desk", "Realistic ideas you can run alongside a day job", "cols", list(d.side_hustle, "side hustles", 1, 2).map(s => ["article", "story", [
      h3(s.idea, "side hustle"), p(s.how, "side hustle details"),
      facts([["Time", s.time_per_week], ["Earnings", s.realistic_earnings], ["Start", s.first_step], ["Caution", s.caution]]), source(s.url)]])),
    section("Thought leaders", "", "cols", list(d.thought_leaders, "thought leaders", 1, 3).map(s => ["article", "story", [
      s.quote ? ["blockquote", "", ["“" + text(s.said, "quote") + "”"]] : ["p", "para", [text(s.said, "remark")]],
      ["div", "who", [text(s.who, "speaker") + " ", ...(s.role ? [["span", "", ["· " + text(s.role, "role")]]] : [])]],
      source(s.url, "", !s.quote && "paraphrased")]])),
    section("How others stay current", "", "cols", list(d.stay_current, "stay current", 1, 2).map(s => ["article", "story", [
      ["p", "para", [text(s.tip, "tip")]], source(s.url, s.source)]])),
  );
  return {
    format: 2, date: d.date, number: d.edition, blocks,
    line: day.toLocaleDateString("en-US", { dateStyle: "full", timeZone: "UTC" }).toUpperCase() + "\nNO. " + d.edition,
  };
}
