'use client';
import { Column } from '@umami/react-zen';
import { RankList } from '@/components/charts/RankList';
import { StackedBars } from '@/components/charts/StackedBars';
import { LoadingPanel } from '@/components/common/LoadingPanel';
import { PageTitle } from '@/components/common/PageTitle';
import { Panel } from '@/components/common/Panel';
import { useExperimentText } from '@/components/experiments/hooks';
import { useActiveUsersQuery, useRealtimeQuery, useTimezone } from '@/components/hooks';
import { REALTIME_INTERVAL, REALTIME_RANGE } from '@/lib/constants';
import { formatNumber } from '@/lib/format';
import type { RealtimeData } from '@/lib/types';
import { RealtimeLog } from './RealtimeLog';
import styles from './RealtimePage.module.css';

const MINUTE = 60 * 1000;
const count = (value: number) => Math.round(value).toLocaleString();

// Every minute of the window up to the moment of the answer, the quiet ones too.
function minuteSeries({ summary, timestamp }: RealtimeData) {
  const last = Math.floor(timestamp / MINUTE);
  const counts = new Map(
    summary.minutes.map(({ t, y }) => [Math.floor(Date.parse(t) / MINUTE), y]),
  );
  const minutes = Array.from({ length: REALTIME_RANGE }, (_, i) => last - REALTIME_RANGE + 1 + i);

  return {
    days: minutes.map(minute => new Date(minute * MINUTE).toISOString()),
    values: minutes.map(minute => counts.get(minute) ?? 0),
  };
}

const asRows = (items: { name: string; y: number }[]) =>
  items.map(({ name, y }) => ({ key: name, name, value: y }));

export function RealtimePage({ websiteId }: { websiteId: string }) {
  const text = useExperimentText();
  const { timezone } = useTimezone();
  const { data, isLoading, error } = useRealtimeQuery(websiteId);
  const { data: online } = useActiveUsersQuery(websiteId, { refetchInterval: REALTIME_INTERVAL });
  const series = data && minuteSeries(data);

  return (
    <Column gap="2">
      <PageTitle
        title={text.onlineNow}
        figure={online ? formatNumber(online.visitors ?? 0) : undefined}
        description={text.onlineNowHint}
      />
      <LoadingPanel data={data} isLoading={isLoading} error={error} minHeight="300px">
        {data && series && (
          <div className={styles.grid}>
            <Panel>
              <StackedBars
                title={text.perMinute}
                subtitle={text.last30Minutes}
                timeZone={timezone}
                days={series.days}
                series={[{ key: 'events', name: text.eventNames, values: series.values }]}
                format={count}
              />
            </Panel>
            <Panel title={text.eventNames}>
              <RankList
                rows={asRows(data.summary.names)}
                format={count}
                empty={text.noLiveEvents}
              />
            </Panel>
            <Panel>
              <RealtimeLog data={data} />
            </Panel>
            <Panel title={text.pages}>
              <RankList
                rows={asRows(data.summary.paths)}
                format={count}
                empty={text.noLiveEvents}
              />
            </Panel>
          </div>
        )}
      </LoadingPanel>
    </Column>
  );
}
