import type { ReactNode } from 'react';
import styles from './StatTile.module.css';

export interface StatTileProps {
  label?: ReactNode;
  value: ReactNode;
  // A ChangeLabel or another small mark at the top right.
  mark?: ReactNode;
  lead?: boolean;
}

export function StatTile({ label, value, mark, lead }: StatTileProps) {
  return (
    <div className={`${styles.tile} ${lead ? styles.lead : ''}`}>
      <div className={styles.head}>
        <span>{label}</span>
        {mark}
      </div>
      <div className={styles.value}>{value}</div>
    </div>
  );
}

export function StatTiles({ children }: { children: ReactNode }) {
  return <div className={styles.tiles}>{children}</div>;
}
