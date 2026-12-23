'use client';
import { Grid, Text } from '@umami/react-zen';
import { PulseLineChart } from '@/components/charts/PulseLineChart';
import { LoadingPanel } from '@/components/common/LoadingPanel';
import { Panel } from '@/components/common/Panel';
import { useExperimentText } from '@/components/experiments/hooks';
import { useApi } from '@/components/hooks/useApi';
import { count, Kpis } from './parts';
import styles from './pikme.module.css';
import { usePeriod } from './usePeriod';

interface ActiveUsersRow {
  day: string;
  dau: number;
  wau: number;
  mau: number;
}

const share = (value: number) => `${(value * 100).toFixed(1)}%`;

// DAU, WAU and MAU by people. It comes from Umami's own events, so it loads and
// fails on its own, apart from the app database.
export function Audience({ websiteId }: { websiteId: string }) {
  const text = useExperimentText();
  const { startAt, endAt, timezone } = usePeriod();
  const { get, useQuery } = useApi();
  const { data, isLoading, isFetching, error } = useQuery<ActiveUsersRow[]>({
    queryKey: ['website:active-users', { websiteId, startAt, endAt, timezone }],
    queryFn: () => get(`/websites/${websiteId}/active-users`, { startAt, endAt, timezone }),
    enabled: !!websiteId,
  });

  const rows = data ?? [];
  const days = rows.map(row => row.day);
  const last = rows[rows.length - 1];
  const stickiness = rows.map(row => (row.mau ? row.dau / row.mau : null));

  return (
    <section>
      <div className={styles.section}>
        <h2 className={styles.sectionTitle}>{text.audience}</h2>
        <Text color="muted">{text.activeUsersHint}</Text>
      </div>
      <LoadingPanel data={data} isLoading={isLoading} isFetching={isFetching} error={error}>
        <div className={styles.page}>
          {last && (
            <Kpis
              items={[
                { label: text.dau, value: count(last.dau) },
                { label: text.wau, value: count(last.wau) },
                { label: text.mau, value: count(last.mau) },
                { label: text.stickiness, value: last.mau ? share(last.dau / last.mau) : '—' },
              ]}
            />
          )}
          {days.length > 1 && (
            <Grid columns={{ base: 'minmax(0, 1fr)', xl: 'repeat(2, minmax(0, 1fr))' }} gap="2">
              <Panel>
                <PulseLineChart
                  title={text.people}
                  days={days}
                  series={[
                    { key: 'dau', name: text.dau, values: rows.map(row => row.dau) },
                    { key: 'wau', name: text.wau, values: rows.map(row => row.wau) },
                    { key: 'mau', name: text.mau, values: rows.map(row => row.mau) },
                  ]}
                  format={count}
                />
              </Panel>
              <Panel>
                <PulseLineChart
                  title={text.stickiness}
                  days={days}
                  series={[{ key: 'stickiness', name: text.stickiness, values: stickiness }]}
                  format={share}
                />
              </Panel>
            </Grid>
          )}
        </div>
      </LoadingPanel>
    </section>
  );
}
