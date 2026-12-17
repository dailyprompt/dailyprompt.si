import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { createElement, Fragment, type ReactNode } from "react";
import { JsonLd } from "@/components/JsonLd";
import { editions, formatDate, getEdition, toolsInEdition, type Edition, type EditionNode } from "@/lib/data";
import { abs, breadcrumbLd, SITE_NAME } from "@/lib/seo";
import { sectionId, sectionName, sourceUrl } from "../content";
import styles from "./issue.module.css";

export function generateStaticParams() {
  return editions.map((e) => ({ date: e.date }));
}

export async function generateMetadata({ params }: PageProps<"/editions/[date]">): Promise<Metadata> {
  const { date } = await params;
  const e = getEdition(date);
  if (!e) return {};
  const path = "/editions/" + e.date;
  return {
    title: e.headline + " · No. " + e.edition,
    description: e.dek,
    alternates: { canonical: path },
    openGraph: {
      type: "article",
      title: e.headline,
      description: e.dek,
      publishedTime: e.date,
      siteName: SITE_NAME,
      url: path,
      images: ["/og.jpg"],
    },
  };
}

function Neighbor({ issue, previous }: { issue?: Edition; previous?: boolean }) {
  if (!issue) return <span />;
  const direction = previous ? "Previous" : "Next";
  const date = formatDate(issue.date);
  return (
    <Link href={"/editions/" + issue.date} aria-label={direction + " issue, No. " + issue.edition + ", " + date}>
      {previous && "← "}No. {issue.edition}
      <time dateTime={issue.date}> · {date}</time>
      {!previous && " →"}
    </Link>
  );
}

function Pager({ i }: { i: number }) {
  return (
    <nav className={styles.pager} aria-label="Edition navigation">
      <Neighbor issue={editions[i + 1]} previous />
      <Link href="/editions">All issues</Link>
      <Neighbor issue={editions[i - 1]} />
    </nav>
  );
}

// A closed vocabulary of public editorial markup. Source text is always a React
// text child, and the only attribute the article may provide is an external URL.
const tags = new Set("div span h2 p aside ul li section article h3 a small ol b dl dt dd blockquote".split(" "));

function renderNode(node: EditionNode | string, key: number, id?: string): ReactNode {
  if (typeof node === "string") return node;
  const [tag, classes, children, href] = node;
  const className = classes.split(" ").map(c => styles[c]).filter(Boolean).join(" ") || undefined;
  const url = tag === "a" ? sourceUrl(href) : undefined;
  const external = url ? { href: url, target: "_blank", rel: "noopener noreferrer" } : {};
  const news = classes.split(" ").includes("news");
  let story = 0;
  const content = children.map((n, k) => {
    // In the source the Try label and example are separate blocks.
    if (classes === "you" && k === 1 && typeof n === "string") return " " + n.trimStart();
    // Existing links on the front page target the story numbers in Top news.
    const anchor = news && typeof n !== "string" && n[0] === "article" ? "story-" + ++story : undefined;
    return renderNode(n, k, anchor);
  });
  return createElement(tags.has(tag) ? tag : "span", { className, key, id, ...external }, content);
}

function FullIssue({ sections }: { sections: EditionNode[] }) {
  const parts = sections.filter(n => n[1] !== "lead").map((block, i) => ({
    block,
    id: sectionId(block, i),
    name: sectionName(block),
  }));
  return (
    <>
      <nav className={styles.contents} aria-label="In this issue" id="contents">
        {parts.map(p => p.name && <a key={p.id} href={"#" + p.id}>{p.name}</a>)}
      </nav>
      {parts.map(({ block, id }, i) => (
        <Fragment key={id}>
          {renderNode(block, i, id)}
          <a className={styles.back} href="#contents">Back to contents ↑</a>
        </Fragment>
      ))}
    </>
  );
}

// Older directory imports contain only the lead, top news and new tools.
function BriefIssue({ e }: { e: Edition }) {
  return (
    <>
      <section className={styles.sec} aria-labelledby="top-h">
        <h2 id="top-h">Top news</h2>
        <div className={styles.cols}>
          {e.top_news.map((n, k) => (
            <article key={k} id={"story-" + (k + 1)} className={styles.story}>
              <h3>{n.title}</h3>
              <p>{n.summary}</p>
              <div className={styles.src}>
                <a href={sourceUrl(n.url)} target="_blank" rel="noopener noreferrer">{n.source}</a>
                {n.published && <time dateTime={n.published}>{n.published}</time>}
              </div>
            </article>
          ))}
        </div>
      </section>
      {e.new_tools.length > 0 && (
        <section className={styles.sec} aria-labelledby="tools-h">
          <h2 id="tools-h">New tools in this edition</h2>
          <ul className={styles.directory}>
            {e.new_tools.map(t => (
              <li key={t.name}>
                <a href={sourceUrl(t.url)} target="_blank" rel="noopener noreferrer">{t.name}</a>
                <p>{[t.category, t.update].filter(Boolean).join(" · ")}</p>
              </li>
            ))}
          </ul>
        </section>
      )}
    </>
  );
}

export default async function EditionPage({ params }: PageProps<"/editions/[date]">) {
  if (!styles.issue || !styles.headline || !styles.contents || !styles.cols) {
    throw new Error("The issue CSS module did not load.");
  }
  const { date } = await params;
  const e = getEdition(date);
  if (!e) notFound();
  const i = editions.indexOf(e);
  const directory = toolsInEdition(e);
  const lead = e.sections?.find(n => n[1] === "lead");
  const brief = lead?.[2].find(n => typeof n !== "string" && n[1] === "brief");
  const path = "/editions/" + e.date;
  const dateline = new Date(e.date + "T12:00:00Z").toLocaleDateString("en-US", {
    dateStyle: "full", timeZone: "UTC",
  });
  return (
    <article data-edition={`${e.date}:${e.edition}`} className={"mx-auto max-w-6xl px-4 sm:px-6 " + styles.issue}>
      <JsonLd data={[
        breadcrumbLd([["The archive", "/editions"], ["No. " + e.edition, path]]),
        {
          "@context": "https://schema.org",
          "@type": "NewsArticle",
          mainEntityOfPage: abs(path),
          headline: e.headline,
          description: e.dek,
          datePublished: e.date,
          publisher: { "@type": "Organization", name: SITE_NAME },
        },
      ]} />
      <Pager i={i} />
      {e.edition <= 18 && (
        <p className={styles.early}>
          <span className="label">Early edition</span>
          The first 18 issues included a section on AI in finance and law.
        </p>
      )}
      <header className={styles.headline}>
        <div>
          <div className="label">No. {e.edition} · <time dateTime={e.date}>{dateline}</time></div>
          <h1>{e.headline}</h1>
          <p>{e.dek}</p>
        </div>
        {brief && renderNode(brief, 0)}
      </header>
      {e.sections?.length ? <FullIssue sections={e.sections} /> : <BriefIssue e={e} />}
      {directory.length > 0 && (
        <section className={styles.sec} aria-labelledby="directory">
          <h2 id="directory">In the tools directory</h2>
          <ul className={styles.directory}>
            {directory.map(t => (
              <li key={t.slug}>
                <Link href={"/tools/" + t.slug}>{t.name}</Link>
                <p>{t.verdict}</p>
              </li>
            ))}
          </ul>
        </section>
      )}
      <Pager i={i} />
    </article>
  );
}
