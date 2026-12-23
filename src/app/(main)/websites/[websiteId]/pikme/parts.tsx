'use client';
import { Column, DataTable, Heading, Icon, Row, Text } from '@umami/react-zen';
import type { CSSProperties, ReactNode } from 'react';
import { LinkButton } from '@/components/common/LinkButton';
import { Panel } from '@/components/common/Panel';
import { useExperimentText } from '@/components/experiments/hooks';
import { useNavigation } from '@/components/hooks';
import { Settings } from '@/components/icons';
import { WebsiteDateFilter } from '@/components/input/WebsiteDateFilter';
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

// One thin row instead of the site header: the section on the left, the period
// and the site settings on the right.
export function PageBar({
  websiteId,
  title,
  withDates = true,
}: {
  websiteId: string;
  title: string;
  withDates?: boolean;
}) {
  const text = useExperimentText();
  const { renderUrl } = useNavigation();

  return (
    <Row alignItems="center" justifyContent="space-between" gap="3" wrap="wrap">
      <Heading size="xl">{title}</Heading>
      <Row alignItems="center" gap="2">
        {withDates && <WebsiteDateFilter websiteId={websiteId} />}
        <LinkButton
          href={renderUrl(`/websites/${websiteId}/settings`, false)}
          variant="quiet"
          aria-label={text.settings}
        >
          <Icon>
            <Settings />
          </Icon>
        </LinkButton>
      </Row>
    </Row>
  );
}

export interface Kpi {
  label: string;
  value: string;
  // Change against the previous period, already formatted with its sign.
  change?: string;
}

// The headline numbers in one row, in the same order as the charts below.
export function Kpis({ items, note }: { items: Kpi[]; note?: string }) {
  return (
    <Panel>
      <Column gap="3">
        <div className={styles.kpis}>
          {items.map(item => (
            <Column key={item.label} gap="1" className={styles.kpi}>
              <Text color="muted" size="sm">
                {item.label}
              </Text>
              <Text size="2xl" weight="bold" className={styles.figure}>
                {item.value}
              </Text>
              {item.change && (
                <Text color="muted" size="sm" className={styles.figure}>
                  {item.change}
                </Text>
              )}
            </Column>
          ))}
        </div>
        {note && (
          <Text color="muted" size="sm">
            {note}
          </Text>
        )}
      </Column>
    </Panel>
  );
}

export function Table({
  title,
  data,
  children,
}: {
  title: string;
  data: any[];
  children: ReactNode;
}) {
  return (
    <Panel>
      <Column gap="3">
        <Text weight="bold">{title}</Text>
        <div className={styles.table}>
          <DataTable data={data}>{children}</DataTable>
        </div>
      </Column>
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

  return (
    <Panel>
      <Column gap="3">
        <Column gap="1">
          <Text weight="bold">{title}</Text>
          <Text color="muted" size="sm">
            {hint}
          </Text>
        </Column>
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
                  <td>{row.weekStart}</td>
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
      </Column>
    </Panel>
  );
}
