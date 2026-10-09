'use client';
import { Column, Grid, Heading, Text } from '@umami/react-zen';
import { WebsiteControls } from '@/app/(main)/websites/[websiteId]/WebsiteControls';
import { PulseLineChart } from '@/components/charts/PulseLineChart';
import { LoadingPanel } from '@/components/common/LoadingPanel';
import { Panel } from '@/components/common/Panel';
import { useExperimentText } from '@/components/experiments/hooks';
import { useApi } from '@/components/hooks/useApi';
import { useDateParameters } from '@/components/hooks/useDateParameters';

interface ActiveUsersRow {
  day: string;
  dau: number;
  wau: number;
  mau: number;
}

const count = (value: number) => Math.round(value).toLocaleString();
const share = (value: number) => `${(value * 100).toFixed(1)}%`;

function Tile({ label, value }: { label: string; value: string }) {
  return (
    <Column gap="1">
      <Text color="muted">{label}</Text>
      <Text size="3xl" weight="bold">
        {value}
      </Text>
    </Column>
  );
}

export function ActiveUsersPage({ websiteId }: { websiteId: string }) {
  const text = useExperimentText();
  const { startAt, endAt, timezone } = useDateParameters();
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
    <Column gap>
      <WebsiteControls websiteId={websiteId} allowFilter={false} />
      <LoadingPanel data={data} isLoading={isLoading} isFetching={isFetching} error={error}>
        <Column gap="4">
          <Panel>
            <Column gap="4">
              <Column gap="1">
                <Heading size="lg">{text.activeUsers}</Heading>
                <Text color="muted">{text.activeUsersHint}</Text>
              </Column>
              {last && (
                <Grid columns={{ base: '1fr 1fr', md: 'repeat(4, 1fr)' }} gap="4">
                  <Tile label={text.dau} value={count(last.dau)} />
                  <Tile label={text.wau} value={count(last.wau)} />
                  <Tile label={text.mau} value={count(last.mau)} />
                  <Tile
                    label={text.stickiness}
                    value={last.mau ? share(last.dau / last.mau) : '—'}
                  />
                </Grid>
              )}
              {last && <Text color="muted">{`${text.lastDay}: ${last.day}`}</Text>}
            </Column>
          </Panel>
          {days.length > 1 && (
            <Panel>
              <Grid columns={{ base: '1fr', lg: '1fr 1fr' }} gap="6">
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
                <PulseLineChart
                  title={text.stickiness}
                  days={days}
                  series={[{ key: 'stickiness', name: text.stickiness, values: stickiness }]}
                  format={share}
                />
              </Grid>
            </Panel>
          )}
        </Column>
      </LoadingPanel>
    </Column>
  );
}
