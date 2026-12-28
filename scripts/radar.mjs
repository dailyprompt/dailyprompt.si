import { existsSync, readFileSync } from "node:fs";
import { join } from "node:path";

// Always listed first, in this order.
export const frontier = ["Anthropic", "OpenAI", "Google", "xAI", "Meta"];

const shift = (iso, days) => new Date(Date.parse(iso) + days * 864e5).toISOString().slice(0, 10);

// The email's one-line link to Release Radar. There is no line on a day without a
// frontier release, or when the page is missing. A problem here never stops the email.
export function radarLine(date, dir = join(process.cwd(), "data/radar")) {
  try {
    const file = d => join(dir, d + ".json");
    if (!existsSync(file(date))) return null;
    const friday = new Date(date).getUTCDay() === 5;
    const releases = (friday ? [-4, -3, -2, -1, 0] : [0]).map(n => shift(date, n)).filter(d => existsSync(file(d)))
      .flatMap(d => JSON.parse(readFileSync(file(d), "utf8")).releases);
    const names = frontier.filter(name => releases.some(r => r.company === name));
    if (!names.length) return null;
    const total = releases.length;
    return {
      intro: friday ? "The week in AI releases, on one page."
        : "New from " + new Intl.ListFormat("en-US").format(names) + ".",
      link: total === 1 ? "See the release" : `See all ${total} releases`,
      path: "/radar/" + date,
    };
  } catch {
    return null;
  }
}
