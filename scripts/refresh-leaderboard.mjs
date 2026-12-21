import { existsSync } from "node:fs";
import { mkdir, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { pathToFileURL } from "node:url";
import { setTimeout as wait } from "node:timers/promises";
import { boardFor, categories, validateBoard } from "./leaderboard.mjs";
import { pacific } from "./import-archive.mjs";

const makers = { openai: "OpenAI", google: "Google", meta: "Meta", anthropic: "Anthropic",
  xai: "xAI", deepseek: "DeepSeek", bytedance: "ByteDance", alibaba: "Alibaba", mistral: "Mistral" };

async function readGroup(key, fetcher) {
  const params = new URLSearchParams({
    dataset: "lmarena-ai/leaderboard-dataset", config: key, split: "latest", offset: "0", length: "8",
  });
  const response = await fetcher("https://datasets-server.huggingface.co/rows?" + params,
    { signal: AbortSignal.timeout(15000), redirect: "error" });
  if (!response.ok) throw new Error("Arena dataset HTTP " + response.status);
  const { rows } = await response.json();
  const top = rows.map(r => r.row).filter(row => row.category === "overall" && row.rank <= 3)
    .sort((a, b) => a.rank - b.rank);
  if (top.length !== 3 || top.some(row => row.leaderboard_publish_date !== top[0].leaderboard_publish_date
    || !Number.isFinite(row.rating) || typeof row.organization !== "string"))
    throw new Error("Incomplete Arena results for " + key);
  return {
    date: top[0].leaderboard_publish_date,
    models: top.map(row => ({
      rank: row.rank, name: row.model_name,
      maker: Object.hasOwn(makers, row.organization) ? makers[row.organization] : row.organization,
      score: Math.round(row.rating),
    })),
  };
}

export async function collect(date, afterPublication, previous, fetcher = fetch, attempts = 3) {
  const board = { checked: date, afterPublication };
  await Promise.all(categories.map(async ({ key }) => {
    for (let retry = 1; ; retry++) {
      try {
        const group = await readGroup(key, fetcher);
        const last = previous?.groups.find(g => g.key === key);
        if (last && group.date < last.date) throw new Error("Arena date moved backwards for " + key);
        board[key] = group;
        return;
      } catch (error) {
        if (retry >= attempts) throw error;
        await wait(retry * 3000);
      }
    }
  }));
  return validateBoard(board);
}

async function main() {
  const date = pacific();
  const folder = join(process.cwd(), "data/leaderboards");
  const file = join(folder, date + ".json");
  const previous = boardFor(undefined, folder);
  if (previous?.checked === date) return console.log("Already checked", date);
  const late = previous !== null && existsSync(join(process.cwd(), "data/editions", date + ".json"));
  const board = await collect(date, late, previous);
  if (pacific() !== date) throw new Error("Pacific date changed during refresh");
  await mkdir(folder, { recursive: true });
  await writeFile(file, JSON.stringify(board, null, 2) + "\n", { flag: "wx" });
  console.log("Checked", date, ...categories.map(({ key }) => key + " " + board[key].date));
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) await main();
