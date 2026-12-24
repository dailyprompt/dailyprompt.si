// The archive stores the original, validated editorial record. Both public
// renderers apply this order only to issues with a ranking snapshot.
// Issues saved with "format": 2 use the layout introduced in December 2026.
export const boardTitle = "The AI Leaderboard";
const firstOrder = [
  "Top news", "Week in review", boardTitle, "New tools radar", "Top 3 bots", "Top 3 skills",
  "Prompt codes", "Try this today", "What everyday people are doing", "Side hustle desk",
  "Thought leaders", "Poll of the day", "How others stay current", "Sources",
];
const daily = ["Tools worth trying", "Top 3 skills", "Prompt codes", "Today's prompt", "What everyday people are doing"];
const friday = ["Side hustle desk", "Thought leaders", "How others stay current"];
const secondOrder = [
  "Top news", boardTitle, "Week in review", daily[0], "Price and plan changes", ...daily.slice(1), ...friday,
];
export const sectionOrder = format => format === 2 ? secondOrder : firstOrder;

// Sections that must be present before a complete issue is accepted or emailed.
export function requiredSections({ format, edition, review }) {
  if (format === 2) return ["Top news", ...daily, ...(review ? friday : [])];
  const names = ["Top news", "Try this today", "Top 3 bots", "Top 3 skills", "Side hustle desk",
    "Thought leaders", "What everyday people are doing", "How others stay current", "Sources"];
  // Editions 1–20 predate the twelve-section format.
  return edition >= 21 ? [...names, "New tools radar", "Prompt codes", "Poll of the day"] : names;
}

export function orderedSections(sections, format) {
  const order = sectionOrder(format);
  const parts = new Map();
  for (const block of sections) {
    if (block[1] === "lead") continue;
    const title = block[1] === "week" ? "Week in review" : block[2][0][2][0].trim();
    if (!order.includes(title) || title === boardTitle || parts.has(title))
      throw new Error("Review unexpected issue section.");
    parts.set(title, block);
  }
  return order.filter(name => name === boardTitle || parts.has(name))
    .map(name => ({ name, block: parts.get(name) }));
}
