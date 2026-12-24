import { existsSync, readFileSync, readdirSync } from "node:fs";
import { join } from "node:path";

export const arena = "https://arena.ai/leaderboard";
export const license = "https://creativecommons.org/licenses/by/4.0/";
export const categories = [
  { key: "text", chart: "language", title: "Language models", url: "https://arena.ai/leaderboard/chat/text" },
  { key: "text_to_image", chart: "image", title: "Image generation", url: "https://arena.ai/leaderboard/image/text-to-image" },
  { key: "text_to_video", chart: "video", title: "Video generation", url: "https://arena.ai/leaderboard/video/text-to-video" },
];

function validDate(value) {
  return /^\d{4}-\d{2}-\d{2}$/.test(value) && Number.isFinite(Date.parse(value))
    && new Date(value).toISOString().slice(0, 10) === value;
}

function validName(value) {
  return typeof value === "string" && value.length <= 100 && value.trim().length > 0
    && !/[<>{}\p{C}]/u.test(value) && !value.includes("://");
}

export function validateBoard(board) {
  if (!validDate(board?.checked) || typeof board.afterPublication !== "boolean")
    throw new Error("Invalid leaderboard check date");
  for (const { key } of categories) {
    const group = board[key];
    const rows = group?.models;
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

// A late refresh can update the homepage but cannot rewrite a dated issue or its email.
export function boardFor(date) {
  const folder = join(process.cwd(), "data/leaderboards");
  if (!existsSync(folder)) return null;
  return selectBoard(date, readdirSync(folder), file => JSON.parse(readFileSync(join(folder, file), "utf8")));
}

export function selectBoard(date, names, read) {
  const files = names.filter(name => /^\d{4}-\d\d-\d\d\.json$/.test(name)
    && (!date || name.slice(0, 10) <= date)).sort().reverse();
  const selected = [];
  for (const file of files) {
    try {
      const board = validateBoard(read(file));
      if (file !== board.checked + ".json" || (date === board.checked && board.afterPublication)) continue;
      selected.push(board);
      if (selected.length === 2) break;
    } catch {
      console.warn("Invalid leaderboard snapshot, using earlier results.");
    }
  }
  const [latest, previous] = selected;
  if (!latest) return null;
  const groups = categories.map(category => {
    const { key } = category;
    /** @type {{ name: string, maker: string, rank: number, score: string, movement: string }[]} */
    const models = latest[key].models.map(row => {
      const old = previous?.[key].models.find(m => m.name === row.name && m.maker === row.maker);
      const change = old ? old.rank - row.rank : 0;
      const movement = !old && previous ? "New" : change > 0 ? "↑ " + change : change < 0 ? "↓ " + -change : "";
      const match = row.name.match(/^(.+) \(([^()]+)\)$/);
      return { name: match?.[1] || row.name, maker: row.maker + (match ? " · " + match[2] : ""),
        score: row.score.toLocaleString("en-US"), rank: row.rank, movement };
    });
    return { ...category, date: latest[key].date, models };
  });
  return { checked: latest.checked, groups, moved: whatMoved(groups) };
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
