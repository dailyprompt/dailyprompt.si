import { arena, boardFor, license, shortDate } from "../../../scripts/leaderboard.mjs";
import { boardTitle } from "../../../scripts/edition-layout.mjs";
import styles from "./leaderboard.module.css";

export type Board = NonNullable<ReturnType<typeof boardFor>>;

export function Leaderboard({ board }: { board: Board }) {
  return (
    <section id="leaderboard" className={styles.board} data-rankings={board.checked} aria-labelledby="ranking-title">
      <div className={styles.title}>
        <h2 id="ranking-title">{boardTitle}</h2>
        <time dateTime={board.checked}>Checked {shortDate(board.checked, true)}</time>
      </div>
      <p className={styles.line}>Ranked by people’s votes on Arena. Top three in each category.</p>
      <div className={styles.charts}>
        {board.groups.map(group => (
          <div className={styles.group} key={group.key}>
            <div className={styles.category}>
              <h3><a href={group.url} target="_blank" rel="noopener noreferrer">{group.title} ↗</a></h3>
              <time dateTime={group.date}>Arena updated {shortDate(group.date, group.date.slice(0, 4) !== board.checked.slice(0, 4))}</time>
            </div>
            <ol aria-label={group.title}>
              {group.models.map(model => (
                <li key={model.rank}>
                  <span className={styles.rank}>{model.rank}</span>
                  <span className={styles.model}>{model.name}<small>{model.maker}
                    {model.movement && <b> · {model.movement}</b>}
                  </small></span>
                  <span className={styles.score} aria-label={"Arena rating " + model.score}>{model.score}</span>
                </li>
              ))}
            </ol>
          </div>
        ))}
      </div>
      {board.moved && <p className={styles.moved}><b>What moved:</b> {board.moved}</p>}
      <div className={styles.fine}>
        <div>Source: <a href={arena}>Arena</a> · <a href={license}>CC BY 4.0</a> · Ratings rounded</div>
        <details>
          <summary>How to read the rankings</summary>
          <p>These are Arena’s overall text, text-to-image and text-to-video results. Voters compare anonymous responses to the same prompt. Compare ratings within a category. Small differences can fall within the margin of error.</p>
          <p>“Arena updated” is the day Arena last published that ranking, which isn’t every day. We check every morning and keep the last complete results if a feed is unavailable. Arrows show places gained or lost since the previous check. New means a model entered the top three.</p>
        </details>
      </div>
    </section>
  );
}
