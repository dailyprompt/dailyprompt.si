"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import styles from "./archive.module.css";

type Issue = {
  date: string;
  label: string;
  number: number;
  title: string;
  dek: string;
  review: boolean;
  stories: number;
  tools: number;
};
type Hit = { date: string; excerpt?: string; fragment?: string };
type Result = { query: string; hits?: Map<string, Hit> };
type Props = { issues: Issue[]; months: { value: string; label: string }[] };

export default function Archive({ issues, months }: Props) {
  const [query, setQuery] = useState("");
  const [month, setMonth] = useState("");
  const [review, setReview] = useState(false);
  const [result, setResult] = useState<Result>();
  const q = query.trim();
  const pending = Boolean(q && result?.query !== q);
  const failed = Boolean(q && !pending && !result?.hits);
  const hits = q && !pending ? result?.hits : undefined;

  useEffect(() => {
    if (!q) return;
    const controller = new AbortController();
    const timer = setTimeout(async () => {
      try {
        const params = new URLSearchParams({ q, view: "json" });
        const res = await fetch("/editions/search?" + params, { signal: controller.signal });
        if (!res.ok) throw new Error();
        const entries: Hit[] = await res.json();
        if (!controller.signal.aborted) setResult({ query: q, hits: new Map(entries.map(x => [x.date, x])) });
      } catch {
        if (!controller.signal.aborted) setResult({ query: q });
      }
    }, 200);
    return () => { clearTimeout(timer); controller.abort(); };
  }, [q]);

  function reset() {
    setMonth("");
    setQuery("");
    setReview(false);
  }
  const rows = issues.filter(e =>
    e.date.startsWith(month) && (!review || e.review) && (!hits || hits.has(e.date))
  );
  return (
    <>
      <form className={styles.filters} action="/editions/search" method="get" role="search"
        onSubmit={event => { if (!failed) event.preventDefault(); }}>
        <label>
          <span className="label">Search all editions</span>
          <input id="search" type="search" name="q" maxLength={150} autoComplete="off" value={query}
            onChange={event => setQuery(event.target.value)} placeholder="Topic, tool, date or issue number" />
        </label>
        <label>
          <span className="label">Month</span>
          <select id="month" name="month" value={month} onChange={event => setMonth(event.target.value)}>
            <option value="">All months</option>
            {months.map(m => <option key={m.value} value={m.value}>{m.label}</option>)}
          </select>
        </label>
        <label className={styles.review}>
          <input type="checkbox" id="review" name="review" checked={review} onChange={event => setReview(event.target.checked)} />
          Friday reviews
        </label>
        <button type="reset" className="btn" onClick={reset}>Reset</button>
        <noscript><button type="submit" className="btn">Find issues</button></noscript>
        {failed && <button type="submit" className="btn">Retry search</button>}
      </form>
      <div className={styles.stats}>
        <p className="label" role="status">
          {pending ? "Searching…" : failed ? "Search unavailable" : rows.length + (rows.length === 1 ? " edition" : " editions")}
        </p>
        <span>Newest first</span>
      </div>
      {failed && <p className="py-5">Showing all matching dates. Retry to search their contents.</p>}
      {!rows.length && !pending && <p className="py-5 italic">No matching editions. Try a different phrase or reset the filters.</p>}
      <ol aria-busy={pending}>
        {rows.map(e => {
          const match = hits?.get(e.date);
          const details = [
            e.review && "Friday review",
            e.stories + (e.stories === 1 ? " story" : " stories"),
            e.tools > 0 && e.tools + (e.tools === 1 ? " tool" : " tools"),
          ].filter(Boolean).join(" · ");
          return (
            <li key={e.date}>
              <Link className={styles.issue} prefetch={false}
                href={"/editions/" + e.date + (match?.fragment ? "#" + match.fragment : "")}>
                <div className={styles.dateline}>
                  <span>No. {e.number}</span>
                  <time dateTime={e.date}>{e.label}</time>
                  {e.number <= 18 && <span className="label">Early edition</span>}
                </div>
                <div>
                  <h2>{e.title}</h2>
                  {match?.excerpt ? <p className={styles.match}>{match.excerpt}</p> : <p className={styles.dek}>{e.dek}</p>}
                  <p className={styles.details}>{details}</p>
                </div>
                <span aria-hidden="true" className={styles.arrow}>→</span>
              </Link>
            </li>
          );
        })}
      </ol>
    </>
  );
}
