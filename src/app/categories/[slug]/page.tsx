import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { JsonLd } from "@/components/JsonLd";
import { PricingTag, SponsoredTag } from "@/components/ToolCard";
import { categories, formatDate, getCategory, hostname, toolsInCategory } from "@/lib/data";
import { FactCell } from "@/components/FactCell";
import { categoryExtras, pagePath, pagesForCategory } from "@/lib/pages";
import { breadcrumbLd, itemListLd } from "@/lib/seo";

export function generateStaticParams() {
  return categories.map((c) => ({ slug: c.slug }));
}

export async function generateMetadata({
  params,
}: PageProps<"/categories/[slug]">): Promise<Metadata> {
  const { slug } = await params;
  const c = getCategory(slug);
  if (!c) return {};
  return {
    title: c.headline,
    description: c.meta_description,
    alternates: { canonical: `/categories/${c.slug}` },
    openGraph: { title: c.headline, description: c.meta_description },
  };
}

// A "Best AI tools for ..." money page: the short answer first (quotable by
// AI assistants), then a table to scan, then our verdict on every tool.
export default async function CategoryPage({ params }: PageProps<"/categories/[slug]">) {
  const { slug } = await params;
  const c = getCategory(slug);
  if (!c) notFound();
  const list = toolsInCategory(slug);
  // A single edit must never move the verification date for the entire list.
  const dates = list.map(t => t.updated).sort();
  const oldest = dates[0];
  const news = c.noteworthy;
  const names = new Map(list.map(t => [t.slug, t.name]));
  const picks = [
    ["Editor’s pick", c.picks.editor],
    ["Best free option", c.picks.free],
    ["Best for beginners", c.picks.beginner],
  ] as const;
  const extras = categoryExtras(slug);
  const related = pagesForCategory(slug);

  return (
    <div className="mx-auto max-w-4xl px-4 sm:px-6">
      <JsonLd data={[breadcrumbLd([[c.name, `/categories/${c.slug}`]]), itemListLd(c, list)]} />
      <header className="py-8 text-center">
        <p className="label">
          <Link href="/#categories" className="hover:text-hover">Browse by task</Link> &middot; {c.name}
        </p>
        <h1 className="mt-3 font-display text-4xl font-bold leading-[1.1] sm:text-5xl">
          {c.headline}
        </h1>
        <p className="mx-auto mt-4 max-w-3xl text-lg italic">{c.intro}</p>
        <p className="mt-4 text-sm text-muted">
          {list.length} tools &middot; {oldest === dates.at(-1) ? "Last verified" : "All verified since"} <time dateTime={oldest}>{formatDate(oldest)}</time> &middot;{" "}
          <Link href="/about#how-we-review" className="link whitespace-nowrap">How we review</Link>
        </p>
      </header>

      <section aria-label="Our recommendations" className="border-y-2 border-ink py-1">
        <div className="grid divide-y divide-rule sm:grid-cols-3 sm:divide-x sm:divide-y-0">
          {picks.map(([label, pick]) => (
            <a key={label} href={`#${pick.tool}`}
              className="group px-2 py-4 hover:bg-tint sm:px-5 sm:first:pl-0 sm:last:pr-0">
              <h2 className="label !tracking-[0.12em]">{label}</h2>
              <p className="mt-1 font-display text-2xl font-bold leading-tight group-hover:underline">
                {names.get(pick.tool)}
              </p>
              <p className="mt-2 text-sm leading-relaxed">{pick.reason}</p>
            </a>
          ))}
        </div>
      </section>

      <section aria-labelledby="news-h" className="mt-5 grid gap-2 border-l-4 border-ink bg-tint p-4 sm:grid-cols-[11rem_1fr] sm:gap-5">
        <div>
          <h2 id="news-h" className="label !tracking-[0.1em]">New &amp; noteworthy</h2>
          <time dateTime={news.date} className="text-xs italic text-muted">{formatDate(news.date)}</time>
        </div>
        <p className="text-sm leading-relaxed">
          <a className="font-bold hover:underline" href={`#${news.tool}`}>{names.get(news.tool)}</a>
          {" · "}{news.detail}{" "}
          <a className="link whitespace-nowrap" href={news.source}>Source <span aria-hidden="true">↗</span></a>
        </p>
      </section>

      <section aria-labelledby="glance-h" className="mt-8">
        <div className="rule-double" />
        <h2 id="glance-h" className="mt-3 font-display text-2xl font-bold">Compare tools</h2>
        <table className="mt-2 w-full table-fixed border-collapse text-left text-sm">
          <thead>
            <tr className="border-b-2 border-ink">
              <th scope="col" className="label w-2/5 py-2 pr-3 sm:w-1/5">Tool</th>
              <th scope="col" className="label hidden w-[30%] py-2 pr-3 sm:table-cell">What it does</th>
              <th scope="col" className="label hidden w-1/5 py-2 pr-3 sm:table-cell">Best for</th>
              <th scope="col" className="label py-2">Pricing &amp; limits</th>
            </tr>
          </thead>
          <tbody>
            {list.map((t) => (
              <tr key={t.slug} className="border-b border-rule align-top [overflow-wrap:anywhere]">
                <th scope="row" className="py-3 pr-3">
                  <a href={`#${t.slug}`} className="font-display text-base font-bold hover:underline">{t.name}</a>
                  {t.sponsored && <span className="block"><SponsoredTag /></span>}
                  <span className="mt-1 block font-normal italic sm:hidden">{t.best_for}</span>
                </th>
                <td className="hidden py-3 pr-4 sm:table-cell">{t.what}</td>
                <td className="hidden py-3 pr-4 italic sm:table-cell">{t.best_for}</td>
                <td className="py-3">
                  <p className="mb-2 sm:hidden">{t.what}</p>
                  <a className="hover:underline" href={t.source_url}>{t.plan}</a>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </section>

      {extras?.table && (
        <section aria-labelledby="xt-h" className="mt-10">
          <div className="rule-double" />
          <h2 id="xt-h" className="label mt-3">{extras.table.caption}</h2>
          <div className="mt-3 overflow-x-auto">
            <table className="w-full min-w-[34rem] border-collapse text-left text-sm">
              <thead>
                <tr className="border-b-2 border-ink">
                  <th scope="col" className="label py-2 pr-4">Tool</th>
                  {extras.table.rows.map((r) => (
                    <th key={r.label} scope="col" className="label py-2 pr-4">{r.label}</th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {extras.table.tools.map((s) => (
                  <tr key={s} className="border-b border-rule align-top">
                    <th scope="row" className="py-2 pr-4 font-bold">
                      <a href={`#${s}`} className="hover:text-hover">{list.find((t) => t.slug === s)?.name ?? s}</a>
                    </th>
                    {extras.table!.rows.map((r) => (
                      <td key={r.label} className="py-2 pr-4">
                        {r.cells[s] ? <FactCell fact={r.cells[s]} /> : <span className="text-muted">&ndash;</span>}
                      </td>
                    ))}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </section>
      )}

      {extras?.sections?.map((s, i) => (
        <section key={i} aria-labelledby={`xs${i}-h`} className="mt-10">
          <div className="rule-double" />
          <h2 id={`xs${i}-h`} className="mt-4 font-display text-2xl font-bold">{s.heading}</h2>
          {s.body.map((p, j) => (
            <p key={j} className="mt-3 leading-relaxed">{p}</p>
          ))}
          {s.facts && (
            <ul className="mt-3 list-disc pl-5 text-sm">
              {s.facts.map((f, j) => (
                <li key={j} className="mt-1"><FactCell fact={f} /></li>
              ))}
            </ul>
          )}
        </section>
      ))}

      <section aria-labelledby="verdicts-h" className="mt-10">
        <div className="rule-double" />
        <h2 id="verdicts-h" className="label mt-3">Our verdicts</h2>
        <div className="divide-y divide-rule">
          {list.map((t) => (
            <article
              key={t.slug}
              id={t.slug}
              className={`scroll-mt-6 py-6 ${t.sponsored ? "my-4 border-2 border-ink px-4" : ""}`}
            >
              {t.sponsored && (
                <p className="mb-2">
                  <SponsoredTag />{" "}
                  <span className="text-sm italic">This maker pays for placement. The verdict is ours.</span>
                </p>
              )}
              <h3 className="font-display text-2xl font-bold">
                <Link href={`/tools/${t.slug}`} className="hover:text-hover">{t.name}</Link>
              </h3>
              <p className="mt-2 font-display text-lg leading-snug">{t.verdict}</p>
              <p className="mt-2">{t.what}</p>
              <p className="mt-3 text-sm">
                <span className="label text-muted">Best for</span> {t.best_for}
                <span aria-hidden="true"> &middot; </span>
                <PricingTag pricing={t.pricing} />
                <span aria-hidden="true"> &middot; </span>
                <span className="text-muted">
                  Last verified <time dateTime={t.updated}>{formatDate(t.updated)}</time> against{" "}
                  <a href={t.source_url} target="_blank" rel="noopener" className="link">
                    the official site
                  </a>
                </span>
              </p>
              <p className="mt-2 text-sm">
                <Link href={`/tools/${t.slug}`} className="link">{t.name} in detail</Link>
                <span aria-hidden="true"> &middot; </span>
                <a href={t.url} target="_blank" rel="noopener" className="link">
                  {hostname(t.url)}
                  <span className="sr-only"> (opens in a new tab)</span>
                </a>
              </p>
            </article>
          ))}
        </div>
      </section>

      {related.length > 0 && (
        <section aria-labelledby="related-h" className="mt-6">
          <div className="rule-thick" />
          <h2 id="related-h" className="label mt-3">Compare head to head</h2>
          <ul className="mt-2 divide-y divide-rule">
            {related.map((p) => (
              <li key={p.slug} className="py-2">
                <Link href={pagePath(p)} className="font-display text-lg font-bold hover:text-hover">{p.h1}</Link>
                <p className="text-sm">{p.summary}</p>
              </li>
            ))}
          </ul>
        </section>
      )}

      <p className="mt-6 border-t border-rule pt-4 text-sm italic text-muted">
        Listed alphabetically. Sponsored notices, when there are any, sit at the
        top and are always labeled; a sponsor never gets a better verdict. Check the official plan before buying.{" "}
        <Link href="/submit" className="link text-ink">Know a tool we should add?</Link>
      </p>
    </div>
  );
}
