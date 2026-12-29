import { boardFor, shortDate } from "../../../scripts/leaderboard.mjs";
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
      <p className={styles.line}>{board.line}</p>
      <div className={styles.charts}>
        {board.groups.map(group => (
          <div className={styles.group} key={group.key}>
            <div className={styles.category}>
              <h3><a href={group.url} target="_blank" rel="noopener noreferrer">{group.title} ↗</a></h3>
              <time dateTime={group.date}>{group.source}</time>
            </div>
            <ol aria-label={group.title}>
              {group.models.map(model => (
                <li key={model.rank}>
                  <span className={styles.rank}>{model.rank}</span>
                  <span className={styles.model}>{model.name}<small>{model.maker}
                    {model.movement && <b> · {model.movement}</b>}
                  </small></span>
                  <span className={styles.score} aria-label={"Score " + model.score}>{model.score}</span>
                </li>
              ))}
            </ol>
          </div>
        ))}
      </div>
      {board.moved && <p className={styles.moved}><b>What moved:</b> {board.moved}</p>}
      <div className={styles.fine}>
        <div>{board.sources.map((source, i) => (
          <span key={source.url}>{i ? " · " : "Source: "}<a href={source.url}>{source.name}</a></span>
        ))}{board.rounded && " · Ratings rounded"}</div>
        <details>
          <summary>How to read the rankings</summary>
          {board.how.map(text => <p key={text}>{text}</p>)}
        </details>
      </div>
    </section>
  );
}
