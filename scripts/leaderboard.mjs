import { existsSync, readFileSync, readdirSync } from "node:fs";
import { join } from "node:path";

export const arena = "https://arena.ai/leaderboard";
export const license = "https://creativecommons.org/licenses/by/4.0/";
export const categories = [
  { key: "text", chart: "language", title: "Language models", url: "https://arena.ai/leaderboard/chat/text" },
  { key: "text_to_image", chart: "image", title: "Image generation", url: "https://arena.ai/leaderboard/image/text-to-image" },
  { key: "text_to_video", chart: "video", title: "Video generation", url: "https://arena.ai/leaderboard/video/text-to-video" },
];

// Issues from the first data/rankings snapshot on use these sources. Earlier issues keep Arena.
const index = "https://artificialanalysis.ai/leaderboards/models";
const higgsfield = "https://higgsfield.ai/arena";
export const rankings = [
  { key: "overall", chart: "overall", title: "Overall", url: index },
  { key: "image", chart: "image", title: "Image generation", url: higgsfield + "?board=image" },
  { key: "video", chart: "video", title: "Video generation", url: higgsfield + "?board=video" },
];

const arenaText = {
  rounded: true,
  line: "Ranked by people’s votes on Arena. Top three in each category.",
  sources: [{ name: "Arena", url: arena }, { name: "CC BY 4.0", url: license }],
  how: [
    "These are Arena’s overall text, text-to-image and text-to-video results. Voters compare anonymous responses to the same prompt. Compare ratings within a category. Small differences can fall within the margin of error.",
    "“Arena updated” is the day Arena last published that ranking, which isn’t every day. We check every morning and keep the last complete results if a feed is unavailable. Arrows show places gained or lost since the previous check. New means a model entered the top three.",
  ],
};
const rankingsText = {
  rounded: false,
  line: "Overall is ranked by test scores, image and video by people’s votes. Top three in each.",
  sources: [
    { name: "Artificial Analysis (Overall)", url: index },
    { name: "Higgsfield Arena (Image and Video)", url: higgsfield },
  ],
  how: [
    "Overall is the Artificial Analysis Intelligence Index, a weighted average of nine tests covering knowledge work, coding, science and general knowledge. Each model is listed once, at its highest-scoring setting, shown beside the maker.",
    "Image and video are the overall boards on Higgsfield Arena, where people pick the better of two anonymous results. Models Higgsfield lists without a rank are left out. Small differences can fall within the margin of error.",
    "Compare scores only within a chart. The date in a chart is when Higgsfield updated it, or when we last read Artificial Analysis. Arrows show places gained or lost since the previous check. New means a model entered the top three.",
  ],
};

function validDate(value) {
  return /^\d{4}-\d{2}-\d{2}$/.test(value) && Number.isFinite(Date.parse(value))
    && new Date(value).toISOString().slice(0, 10) === value;
}

function validName(value) {
  return typeof value === "string" && value.length <= 100 && value.trim().length > 0
    && !/[<>{}\p{C}]/u.test(value) && !value.includes("://");
}

export function validateBoard(board, groups = categories) {
  if (!validDate(board?.checked) || typeof board.afterPublication !== "boolean")
    throw new Error("Invalid leaderboard check date");
  for (const { key } of groups) {
    const group = board[key];
    const rows = group?.models;
    if (key === "overall" && !/^v\d+(\.\d+)*$/.test(group?.version))
      throw new Error("Invalid index version");
    if (!validDate(group?.date) || group.date > board.checked || !Array.isArray(rows)
      || rows.length !== 3 || rows.some((row, i) => row.rank !== i + 1
        || !validName(row.name) || !validName(row.maker)
        || !Number.isSafeInteger(row.score) || row.score <= 0 || row.score > 10000
        || (i > 0 && row.score > rows[i - 1].score))
      || new Set(rows.map(r => r.name.toLowerCase())).size !== 3)
      throw new Error("Invalid leaderboard for " + key);
  }
  return board;
}

const baseName = name => name.replace(/ \([^()]+\)$/, "").toLowerCase();

// Turns one morning's reading into a snapshot. A chart that is missing or looks wrong keeps its last good
// list and date. Returns no board when nothing new could be used.
export function mergeRankings(read, previous, today) {
  const notes = [], board = { checked: today, afterPublication: false };
  let used = 0;
  for (const group of rankings) {
    const { key, title } = group, next = read?.[key], old = previous[key];
    try {
      if (!next) throw new Error("not read");
      validateBoard({ checked: today, afterPublication: false, [key]: next }, [group]);
      const [low, high] = key === "overall" ? [1, 100] : [500, 3000];
      if (next.models.some(m => m.score < low || m.score > high)) throw new Error("a score is out of range");
      if (new Set(next.models.map(m => baseName(m.name))).size !== 3) throw new Error("a model is listed twice");
      if (next.date < old.date) throw new Error("older than the saved list");
      const known = old.models.map(m => baseName(m.name));
      if (Date.parse(today) - Date.parse(old.date) < 14 * 864e5 && !next.models.some(m => known.includes(baseName(m.name))))
        throw new Error("all three models changed at once");
      board[key] = { date: next.date, ...(next.version && { version: next.version }),
        models: next.models.map(({ rank, name, maker, score }) => ({ rank, name, maker, score })) };
      used++;
    } catch (error) {
      board[key] = old;
      notes.push(`NOTE: ${title} keeps its list from ${old.date} (${error.message}).`);
    }
  }
  return { board: used ? validateBoard(board, rankings) : null, notes };
}

// A late refresh can update the homepage but cannot rewrite a dated issue or its email.
export function boardFor(date) {
  return readBoard(date, "data/rankings", rankings) ?? arenaBoard(date);
}

export function arenaBoard(date) {
  return readBoard(date, "data/leaderboards", categories);
}

function readBoard(date, path, wanted) {
  const folder = join(process.cwd(), path);
  if (!existsSync(folder)) return null;
  return selectBoard(date, readdirSync(folder), file => JSON.parse(readFileSync(join(folder, file), "utf8")), wanted);
}

export function selectBoard(date, names, read, wanted = categories) {
  const files = names.filter(name => /^\d{4}-\d\d-\d\d\.json$/.test(name)
    && (!date || name.slice(0, 10) <= date)).sort().reverse();
  const selected = [];
  for (const file of files) {
    try {
      const board = validateBoard(read(file), wanted);
      if (file !== board.checked + ".json" || (date === board.checked && board.afterPublication)) continue;
      selected.push(board);
      if (selected.length === 2) break;
    } catch {
      console.warn("Invalid leaderboard snapshot, using earlier results.");
    }
  }
  const [latest, previous] = selected;
  if (!latest) return null;
  // A new setting of the same model is not a new model.
  const same = name => wanted === categories ? name : baseName(name);
  const groups = wanted.map(category => {
    const { key } = category;
    /** @type {{ name: string, maker: string, rank: number, score: string, movement: string }[]} */
    const models = latest[key].models.map(row => {
      const old = previous?.[key].models.find(m => same(m.name) === same(row.name) && m.maker === row.maker);
      const change = old ? old.rank - row.rank : 0;
      const movement = !old && previous ? "New" : change > 0 ? "↑ " + change : change < 0 ? "↓ " + -change : "";
      const match = row.name.match(/^(.+) \(([^()]+)\)$/);
      return { name: match?.[1] || row.name, maker: row.maker + (match ? " · " + match[2] : ""),
        score: row.score.toLocaleString("en-US"), rank: row.rank, movement };
    });
    const { date: day, version } = latest[key];
    const updated = shortDate(day, day.slice(0, 4) !== latest.checked.slice(0, 4));
    const source = wanted === categories ? "Arena updated " + updated
      : version ? `Artificial Analysis Intelligence Index ${version}, ${updated}`
        : "Higgsfield Arena, updated " + updated;
    return { ...category, date: day, source, models };
  });
  return { checked: latest.checked, ...(wanted === categories ? arenaText : rankingsText), groups, moved: whatMoved(groups) };
}

// One or two sentences on new entries and climbs. Empty when the order held.
export function whatMoved(groups) {
  const rows = groups.flatMap(({ chart, models }) => models.map(m => ({ ...m, chart, by: m.maker.split(" · ")[0] })));
  return [
    ...rows.filter(m => m.movement === "New").map(m => `${m.name} (${m.by}) entered the ${m.chart} chart at No. ${m.rank}.`),
    ...rows.filter(m => m.movement.startsWith("↑")).map(m => `${m.name} (${m.by}) rose to No. ${m.rank} in the ${m.chart} chart.`),
  ].slice(0, 3).join(" ");
}

export function shortDate(date, year = false) {
  return new Date(date + "T12:00Z").toLocaleDateString("en-US", {
    month: "short", day: "numeric", ...(year && { year: "numeric" }), timeZone: "UTC",
  });
}
