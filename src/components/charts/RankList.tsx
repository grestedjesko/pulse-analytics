import styles from './RankList.module.css';

export interface RankRow {
  key: string;
  name: string;
  value: number;
}

// The most frequent items, largest first: the count, its share and a thin bar.
export function RankList({
  rows,
  format,
  empty,
}: {
  rows: RankRow[];
  format: (value: number) => string;
  empty?: string;
}) {
  const total = rows.reduce((sum, row) => sum + row.value, 0);

  if (!total) return <p className={styles.empty}>{empty}</p>;

  return (
    <div className={styles.list}>
      {rows.map(({ key, name, value }) => (
        <div key={key} className={styles.row}>
          <span className={styles.name}>{name}</span>
          <span className={styles.value}>{format(value)}</span>
          <span className={styles.share}>{`${Math.round((value / total) * 100)}%`}</span>
          <span className={styles.track}>
            <span className={styles.bar} style={{ width: `${(value / total) * 100}%` }} />
          </span>
        </div>
      ))}
    </div>
  );
}
