import type { EditionNode } from "@/lib/data";

export function textOf(node: EditionNode | string): string {
  return typeof node === "string" ? node : node[2].map(textOf).join(" ").replace(/\s+/g, " ").trim();
}

// The heading's optional <small> is a subtitle, too long for the contents line.
export function sectionName(node: EditionNode) {
  if (node[1] === "week") return "Week in review";
  const h = node[2].find((n): n is EditionNode => typeof n !== "string" && n[0] === "h2");
  return h?.[2].filter(n => typeof n === "string" || n[0] !== "small").map(textOf).join(" ").trim() || "";
}

export function sectionId(node: EditionNode, i: number) {
  const slug = sectionName(node).toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/-$/, "");
  return slug || "part-" + (i + 1);
}

export function sourceUrl(href?: string) {
  if (!href) return undefined;
  try {
    const u = new URL(href);
    if (["https:", "http:"].includes(u.protocol) && !u.username && !u.password) return u.href;
  } catch {
    // Display the credit as text if the publisher supplied a malformed URL.
  }
}
