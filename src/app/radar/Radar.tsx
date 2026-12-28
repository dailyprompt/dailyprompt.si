import Link from "next/link";
import {
  addDays, byCompany, format, isFrontier, isWeekly, weekday, weeklies, weekOf,
  type RadarDay, type Release,
} from "@/lib/radar";
import styles from "./radar.module.css";

const monthDay = (iso: string) => format(iso, { month: "long", day: "numeric" });
const short = (iso: string) => format(iso, { month: "short", day: "numeric" });

function range(from: string, to: string) {
  if (from === to) return monthDay(from);
  return from.slice(0, 7) === to.slice(0, 7)
    ? `${monthDay(from)}–${Number(to.slice(8))}`
    : `${monthDay(from)} – ${monthDay(to)}`;
}

function Rows({ releases }: { releases: Release[] }) {
  return byCompany(releases).map((g) => (
    <div key={g.company} className={styles.company}>
      <h3>{g.company}</h3>
      <ul>
        {g.releases.map((r) => (
          <li key={r.title} className={styles.release}>
            <p className={styles.when}>{r.tool && <b>{r.tool}</b>}<time dateTime={r.released}>{short(r.released)}</time></p>
            <div><h4>{r.title}</h4><p>{r.what}</p></div>
            <div className={styles.who}>
              <p className="label">Who gets it</p>
              <p>{r.who}</p>
              <a href={r.url}>{r.url.startsWith("https://github.com/") ? "GitHub" : "Release notes"}</a>
            </div>
          </li>
        ))}
      </ul>
    </div>
  ));
}

function Links({ releases }: { releases: Release[] }) {
  return (
    <dl className={styles.links}>
      {byCompany(releases).map((g) => (
        <div key={g.company}>
          <dt>{g.company}</dt>
          {g.releases.map((r) => (
            <dd key={r.title}><a href={r.url}>{r.tool && !r.title.includes(r.tool) ? `${r.tool}: ${r.title}` : r.title}</a></dd>
          ))}
        </div>
      ))}
    </dl>
  );
}

function Section({ title, releases }: { title: string; releases: Release[] }) {
  const main = releases.filter((r) => r.what);
  const small = releases.filter((r) => !r.what);
  if (!releases.length) return null;
  return (
    <section className={styles.section}>
      <h2>{title}</h2>
      <Rows releases={main} />
      {small.length > 0 && <>{main.length > 0 && <h3 className={styles.also}>Also released</h3>}<Links releases={small} /></>}
    </section>
  );
}

// Weekend releases share a heading; every other day has its own.
function Earlier({ releases }: { releases: Release[] }) {
  const key = (r: Release) => (weekday(r.released) === 0 ? addDays(r.released, -1) : r.released);
  const days = [...new Set(releases.map(key))].sort().reverse();
  if (!days.length) return null;
  return (
    <section className={styles.section}>
      <h2>Earlier this week</h2>
      {days.map((d) => (
        <div key={d} className={styles.earlier}>
          <h3>{weekday(d) === 6 ? `Weekend, ${range(d, addDays(d, 1))}` : format(d, { weekday: "long", month: "long", day: "numeric" })}</h3>
          <Links releases={releases.filter((r) => key(r) === d)} />
        </div>
      ))}
    </section>
  );
}

function ByDay({ releases, from }: { releases: Release[]; from: string }) {
  const days = Array.from({ length: 7 }, (_, i) => addDays(from, i));
  return (
    <section className={styles.section}>
      <h2>Releases by day</h2>
      <table className={styles.byDay}>
        <thead><tr><th scope="col"><span className="sr-only">Company or tool</span></th>{days.map((d) => <th key={d} scope="col">{format(d, { weekday: "short" })}</th>)}</tr></thead>
        <tbody>
          {byCompany(releases).map((g) => (
            <tr key={g.company}>
              <th scope="row">{g.company}</th>
              {days.map((d) => {
                const n = g.releases.filter((r) => r.released === d).length;
                return <td key={d}>{n > 0 && <><span className="sr-only">{n}</span><span aria-hidden="true">{Array.from({ length: n }, (_, i) => <i key={i} />)}</span></>}</td>;
              })}
            </tr>
          ))}
        </tbody>
      </table>
    </section>
  );
}

export function Radar({ day }: { day: RadarDay }) {
  // Fail prerendering if the CSS loader stops exporting the module's classes.
  if (!styles.radar || !styles.release) throw new Error("The Release Radar CSS module did not load.");
  const weekly = isWeekly(day);
  const week = weekOf(day);
  const all = week
    .flatMap((d) => d.releases)
    .sort((a, b) => Number(!!b.top) - Number(!!a.top) || b.released.localeCompare(a.released));
  const shown = weekly ? all : day.releases;
  // Monday covers Friday and the weekend; other weekdays cover the day before.
  const from = addDays(day.date, weekly ? -7 : weekday(day.date) === 1 ? -3 : -1);
  const frontier = shown.filter(isFrontier);
  const past = weeklies.filter((d) => d.date < day.date);

  return (
    <div className={`${styles.radar} mx-auto max-w-6xl px-4 sm:px-6`}>
      <header className={styles.head}>
        <h1>Release Radar</h1>
        <p>New releases from the AI tools people use, updated every weekday.</p>
      </header>
      <p className={styles.dateline}>
        <b>{weekly ? "The week in releases" : format(day.date, { weekday: "long", month: "long", day: "numeric" })}</b>
        {weekly
          ? `${range(from, addDays(day.date, -1))} · ${all.length} releases from ${byCompany(all).length} companies and tools`
          : `Releases from ${range(from, addDays(day.date, -1))}`}
      </p>
      {frontier.length > 0 ? <Section title="Frontier companies" releases={frontier} /> : (
        <section className={styles.section}>
          <h2>Frontier companies</h2>
          <p className={styles.quiet}>No new releases found from Anthropic, OpenAI, Google, xAI or Meta.</p>
        </section>
      )}
      <Section title="Other AI tools" releases={shown.filter((r) => !isFrontier(r))} />
      {weekly ? (
        <>
          {day.popular && (
            <section className={styles.section}>
              <h2>New and popular <small>A recent release getting a lot of attention</small></h2>
              <Rows releases={[day.popular]} />
            </section>
          )}
          <ByDay releases={all} from={from} />
          {day.ahead && day.ahead.length > 0 && (
            <section className={styles.section}>
              <h2>Version changes ahead</h2>
              <ul className={styles.ahead}>
                {day.ahead.map((a) => <li key={a.url + a.date}><b>{a.company}, {monthDay(a.date)}:</b> {a.text} <a href={a.url}>Details</a></li>)}
              </ul>
            </section>
          )}
        </>
      ) : (
        <Earlier releases={week.filter((d) => d !== day).flatMap((d) => d.releases)} />
      )}
      {past.length > 0 && (
        <section className={styles.section}>
          <h2>Past weeks</h2>
          <ul className={styles.past}>
            {past.map((d) => <li key={d.date}><Link href={`/radar/${d.date}`}>{range(addDays(d.date, -7), addDays(d.date, -1))}</Link></li>)}
          </ul>
        </section>
      )}
    </div>
  );
}
