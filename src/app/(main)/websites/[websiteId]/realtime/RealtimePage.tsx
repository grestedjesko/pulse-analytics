'use client';
import { Column } from '@umami/react-zen';
import { LoadingPanel } from '@/components/common/LoadingPanel';
import { PageTitle } from '@/components/common/PageTitle';
import { Panel } from '@/components/common/Panel';
import { useExperimentText } from '@/components/experiments/hooks';
import { useActiveUsersQuery, useRealtimeQuery } from '@/components/hooks';
import { REALTIME_INTERVAL } from '@/lib/constants';
import { formatNumber } from '@/lib/format';
import { RealtimeLog } from './RealtimeLog';

export function RealtimePage({ websiteId }: { websiteId: string }) {
  const text = useExperimentText();
  const { data, isLoading, error } = useRealtimeQuery(websiteId);
  const { data: online } = useActiveUsersQuery(websiteId, { refetchInterval: REALTIME_INTERVAL });

  return (
    <Column gap="2">
      <PageTitle
        title={text.onlineNow}
        figure={online ? formatNumber(online.visitors ?? 0) : undefined}
        description={text.onlineNowHint}
      />
      <Panel>
        <LoadingPanel data={data} isLoading={isLoading} error={error} minHeight="300px">
          {data && <RealtimeLog data={data} />}
        </LoadingPanel>
      </Panel>
    </Column>
  );
}
