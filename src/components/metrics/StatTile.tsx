import type { ReactNode } from 'react';
import styles from './StatTile.module.css';

export interface StatTileProps {
  label?: ReactNode;
  value: ReactNode;
  // A ChangeLabel or another small mark at the top right.
  mark?: ReactNode;
  // The tile picked among its neighbours (see `onSelect`).
  selected?: boolean;
  // Makes the tile a button.
  onSelect?: () => void;
}

export function StatTile({ label, value, mark, selected, onSelect }: StatTileProps) {
  const content = (
    <>
      <span className={styles.head}>
        <span>{label}</span>
        {mark}
      </span>
      <span className={styles.value}>{value}</span>
    </>
  );

  return onSelect ? (
    <button
      type="button"
      className={`${styles.tile} ${styles.button} ${selected ? styles.selected : ''}`}
      aria-pressed={!!selected}
      onClick={onSelect}
    >
      {content}
    </button>
  ) : (
    <div className={styles.tile}>{content}</div>
  );
}

export function StatTiles({ children }: { children: ReactNode }) {
  return <div className={styles.tiles}>{children}</div>;
}
