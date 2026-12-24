import Link from "next/link";
import { createElement, Fragment, type ReactNode } from "react";
import { editions, formatDate, toolsInEdition, type Edition, type EditionNode } from "@/lib/data";
import { CopyPrompt } from "@/components/CopyPrompt";
import { Disclosure } from "@/components/Disclosure";
import { sectionId, sectionName, sourceUrl, textOf } from "./content";
import { boardFor } from "../../../scripts/leaderboard.mjs";
import { boardTitle, orderedSections } from "../../../scripts/edition-layout.mjs";
import { Leaderboard, type Board } from "./Leaderboard";
import styles from "./issue.module.css";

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

function Pager({ i, home }: { i: number; home: boolean }) {
  return (
    <nav className={styles.pager} aria-label="Edition navigation">
      <Neighbor issue={editions[i + 1]} previous />
      <Link href="/editions">All {editions.length} issues</Link>
      {home ? <a href="#find-tools">Find tools ↓</a> : <Neighbor issue={editions[i - 1]} />}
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
    // Keep existing links to individual stories working.
    const anchor = news && typeof n !== "string" && n[0] === "article" ? "story-" + ++story : undefined;
    return renderNode(n, k, anchor);
  });
  const element = createElement(tags.has(tag) ? tag : "span", { className, key, id, ...external }, content);
  if (classes !== "prompt") return element;
  return <Fragment key={key}>{element}<CopyPrompt text={textOf(node)} className={styles.copy} /></Fragment>;
}

function ModelWatch({ edition, board, brief }: { edition: Edition; board: Board; brief: ReactNode }) {
  const parts = orderedSections(edition.sections, edition.format).map(({ name, block }, index) => ({
    name, block: block as EditionNode | undefined, id: block ? sectionId(block, index) : "leaderboard",
  }));
  const [news] = parts;
  const stories = news.block?.[2].find(n => typeof n !== "string" && n[1] === "cols news");
  if (news.name !== "Top news" || !stories || typeof stories === "string") throw new Error("Missing Top news");
  const [lead, ...more] = stories[2];
  if (!lead || typeof lead === "string" || lead[0] !== "article") throw new Error("Missing lead story");
  return (
    <>
      {parts.map(({ name, id, block }, i) => (
        <Fragment key={id}>
          {i === 0 ? (
            <section id={id}>
              <div className={styles.frontBar} id="contents">
                <h2>Top news</h2>
                <Disclosure summary="All sections">
                  <nav aria-label="In this issue">
                    {parts.map((p, j) => (
                      <a key={p.id} href={"#" + p.id}>
                        <span>{String(j + 1).padStart(2, "0")}</span>{p.name}
                      </a>
                    ))}
                  </nav>
                </Disclosure>
              </div>
              <div className={styles.front}>
                <article id="story-1">
                  <h1>{edition.headline}</h1>
                  <p className={styles.deck}>{edition.dek}</p>
                  {lead[2].map((child, j) =>
                    typeof child !== "string" && child[0] === "h3" ? null : renderNode(child, j))}
                </article>
                {brief}
                <div className={styles.cols}>
                  {more.map((story, j) => renderNode(story, j, "story-" + (j + 2)))}
                </div>
              </div>
            </section>
          ) : name === boardTitle ? (
            <Leaderboard board={board} />
          ) : block && renderNode(block, i, id)}
          <div className={styles.follow}>
            <a href="#contents">Back to top ↑</a>
          </div>
        </Fragment>
      ))}
    </>
  );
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

export function Issue({ edition: e, home = false }: { edition: Edition; home?: boolean }) {
  if (!styles.issue || !styles.headline || !styles.contents || !styles.cols) {
    throw new Error("The issue CSS module did not load.");
  }
  const board = boardFor(home ? undefined : e.date);
  const i = editions.indexOf(e);
  const directory = toolsInEdition(e);
  const lead = e.sections?.find(n => n[1] === "lead");
  const brief = lead?.[2].find(n => typeof n !== "string" && n[1] === "brief");
  const dateline = new Date(e.date + "T12:00:00Z").toLocaleDateString("en-US", {
    dateStyle: "full", timeZone: "UTC",
  });
  return (
    <article data-edition={`${e.date}:${e.edition}`} className={"mx-auto max-w-6xl px-4 sm:px-6 " + styles.issue}>
      {board && e.sections?.length ? (
        <ModelWatch edition={e} board={board} brief={brief && renderNode(brief, 0)} />
      ) : (
        <>
          <Pager i={i} home={home} />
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
        </>
      )}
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
      <Pager i={i} home={home} />
    </article>
  );
}
