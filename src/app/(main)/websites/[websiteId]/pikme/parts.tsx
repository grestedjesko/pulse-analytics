'use client';
import { DataTable } from '@umami/react-zen';
import type { CSSProperties, ReactNode } from 'react';
import { Panel } from '@/components/common/Panel';
import { useExperimentText } from '@/components/experiments/hooks';
import { useLocale } from '@/components/hooks/useLocale';
import { ChangeLabel } from '@/components/metrics/ChangeLabel';
import { StatTile, StatTiles } from '@/components/metrics/StatTile';
import type { CohortRow } from '@/queries/sql/business/getBusinessReport';
import styles from './pikme.module.css';

export const count = (value: number) => Math.round(value).toLocaleString();
export const CURRENCY_SYMBOL = process.env.NEXT_PUBLIC_CURRENCY_SYMBOL ?? '';
export const money = (value: number) =>
  CURRENCY_SYMBOL
    ? `${Math.round(value).toLocaleString()} ${CURRENCY_SYMBOL}`
    : Math.round(value).toLocaleString();
export const usd = (value: number) =>
  `$${value.toLocaleString(undefined, { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
export const percent = (value: number | null) => (value == null ? '—' : `${value.toFixed(1)}%`);
export const ratio = (part: number, whole: number) => (whole ? (part / whole) * 100 : null);
export const sum = <T,>(rows: T[], pick: (row: T) => number) =>
  rows.reduce((total, row) => total + pick(row), 0);

export interface Kpi {
  label: string;
  value: string;
  // Change against the previous period. `reverse`: growth is bad news (churn).
  change?: { value: number; label: string; reverse?: boolean };
  selected?: boolean;
  onSelect?: () => void;
}

// The headline numbers in one row.
export function Kpis({ items, note }: { items: Kpi[]; note?: string }) {
  return (
    <div className={styles.kpis}>
      <StatTiles>
        {items.map(({ label, value, change, selected, onSelect }) => (
          <StatTile
            key={label}
            label={label}
            value={value}
            selected={selected}
            onSelect={onSelect}
            mark={
              change && (
                <ChangeLabel value={change.value} reverseColors={change.reverse}>
                  {change.label}
                </ChangeLabel>
              )
            }
          />
        ))}
      </StatTiles>
      {note && <p className={styles.note}>{note}</p>}
    </div>
  );
}

export function Table({
  title,
  description,
  data,
  children,
}: {
  title: string;
  description?: string;
  data: any[];
  children: ReactNode;
}) {
  return (
    <Panel title={title} description={description}>
      <div className={styles.table}>
        <DataTable data={data}>{children}</DataTable>
      </div>
    </Panel>
  );
}

export function Cohorts({
  title,
  hint,
  rows,
  depth,
}: {
  title: string;
  hint: string;
  rows: CohortRow[];
  depth: number;
}) {
  const text = useExperimentText();
  const { locale } = useLocale();
  const weekStart = new Intl.DateTimeFormat(locale, { day: 'numeric', month: 'short' });

  return (
    <Panel title={title} description={hint}>
      <div className={styles.scroll}>
        <table className={styles.cohorts}>
          <thead>
            <tr>
              <th>{text.cohort}</th>
              <th>{text.size}</th>
              {Array.from({ length: depth }, (_, week) => (
                <th key={week}>{`${text.week} ${week}`}</th>
              ))}
            </tr>
          </thead>
          <tbody>
            {rows.map(row => (
              <tr key={row.weekStart}>
                <td>{weekStart.format(new Date(`${row.weekStart}T00:00:00`))}</td>
                <td>{count(row.size)}</td>
                {row.retention.map((value, week) => (
                  <td
                    key={week}
                    className={value == null ? undefined : styles.cell}
                    style={{ '--share': value ?? 0 } as CSSProperties}
                  >
                    {value == null ? '' : percent(value)}
                  </td>
                ))}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </Panel>
  );
}
