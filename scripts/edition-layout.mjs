// The archive stores the original, validated editorial record. Both public
// renderers apply this order only to issues with a ranking snapshot.
export const boardTitle = "The AI Leaderboard";
export const sectionOrder = [
  "Top news", "Week in review", boardTitle, "New tools radar", "Top 3 bots", "Top 3 skills",
  "Prompt codes", "Try this today", "What everyday people are doing", "Side hustle desk",
  "Thought leaders", "Poll of the day", "How others stay current", "Sources",
];

export function orderedSections(sections) {
  const parts = new Map();
  for (const block of sections) {
    if (block[1] === "lead") continue;
    const title = block[1] === "week" ? "Week in review" : block[2][0][2][0].trim();
    if (!sectionOrder.includes(title) || title === boardTitle || parts.has(title))
      throw new Error("Review unexpected issue section.");
    parts.set(title, block);
  }
  return sectionOrder.filter(name => name === boardTitle || parts.has(name))
    .map(name => ({ name, block: parts.get(name) }));
}
