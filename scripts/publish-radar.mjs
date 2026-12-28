/**
 * Publish one weekday's Release Radar. It never touches an issue, so it never sends an email.
 * node scripts/publish-radar.mjs <file>             check only, changes nothing
 * node scripts/publish-radar.mjs <file> --publish   commit and push to main
 */
import { execFileSync } from "node:child_process";
import { existsSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { basename, join } from "node:path";
import { fileURLToPath } from "node:url";
import { pacific } from "./import-archive.mjs";
import { privacyProblems } from "./publish-issue.mjs";

const root = fileURLToPath(new URL("../", import.meta.url));
const run = (command, ...args) => execFileSync(command, args, { cwd: root, encoding: "utf8", stdio: ["ignore", "pipe", "pipe"] }).trim();
const git = (...args) => run("git", ...args);

const [input, flag] = process.argv.slice(2);
let added;
try {
  if (!input || (flag && flag !== "--publish")) throw new Error("Use <file> or <file> --publish");
  const today = pacific();
  if (basename(input) !== today + ".json") throw new Error(`Only today's file, ${today}.json, can be published`);
  const path = `data/radar/${today}.json`;
  if (git("branch", "--show-current") !== "main" || git("status", "--porcelain")) throw new Error("Publish from a clean copy of main");
  git("fetch", "origin", "main");
  git("merge", "--ff-only", "origin/main");
  if (git("rev-parse", "HEAD") !== git("rev-parse", "origin/main")) throw new Error("This copy has unpublished commits");
  if (existsSync(join(root, path))) throw new Error(`${today} is already published`);
  const data = JSON.parse(readFileSync(input, "utf8"));
  const problems = privacyProblems(data, (process.env.PRIVATE_TERMS ?? "").split(","));
  if (problems.length) throw new Error("Contains " + problems.join("; "));
  added = join(root, path);
  writeFileSync(added, JSON.stringify(data, null, 2) + "\n", { flag: "wx" });
  console.log(run("node", "scripts/check-radar.mjs"));
  if (flag) {
    git("add", "--", path);
    git("commit", "-m", `Add Release Radar for ${today}`);
    added = undefined;
    for (let attempt = 1; ; attempt++) {
      try { git("push", "origin", "HEAD:main"); break; }
      catch (error) {
        if (attempt === 3) throw error;
        git("fetch", "origin", "main");
        git("rebase", "origin/main");
      }
    }
    console.log(`Published https://dailyprompt.si/radar/${today} as ${git("rev-parse", "--short", "HEAD")}.`);
  } else console.log("Ready. Nothing was published.");
} catch (error) {
  console.error((error.stderr || error.message).trim());
  process.exitCode = 1;
} finally {
  if (added) rmSync(added, { force: true });
}
