import type { Metadata } from "next";
import { JsonLd } from "@/components/JsonLd";
import { editions, formatDate } from "@/lib/data";
import { breadcrumbLd } from "@/lib/seo";
import Archive from "./Archive";
import styles from "./archive.module.css";

export const metadata: Metadata = {
  title: "The archive",
  description: "Explore previous issues of The Daily Prompt. Find AI news, practical prompts, new tools and Friday reviews.",
  alternates: { canonical: "/editions" },
};

export default function ArchivePage() {
  // Fail prerendering if the CSS loader stops exporting the module's classes.
  if (!styles.head || !styles.filters || !styles.issue) {
    throw new Error("The archive CSS module did not load.");
  }
  const issues = editions.map(e => ({
    date: e.date,
    label: formatDate(e.date),
    number: e.edition,
    title: e.headline,
    dek: e.dek,
    review: Boolean(e.review),
    stories: e.top_news.length,
    tools: e.new_tools.length,
  }));
  const months = [...new Set(issues.map(e => e.date.slice(0, 7)))].map(value => ({
    value,
    label: new Date(value + "-01T12:00:00Z").toLocaleDateString("en-US", {
      month: "long", year: "numeric", timeZone: "UTC",
    }),
  }));

  return (
    <div className="mx-auto max-w-6xl px-4 sm:px-6">
      <JsonLd data={breadcrumbLd([["The archive", "/editions"]])} />
      <header className={styles.head}>
        <h1>The archive</h1>
        {issues.length > 0 && <p>{issues.at(-1)?.label} – {issues[0].label}</p>}
      </header>
      <Archive issues={issues} months={months} />
    </div>
  );
}
