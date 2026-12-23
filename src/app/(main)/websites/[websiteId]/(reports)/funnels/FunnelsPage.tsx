'use client';
import { Column, Grid } from '@umami/react-zen';
import { WebsiteControls } from '@/app/(main)/websites/[websiteId]/WebsiteControls';
import { LoadingPanel } from '@/components/common/LoadingPanel';
import { Panel } from '@/components/common/Panel';
import { useExperimentText } from '@/components/experiments/hooks';
import styles from '@/components/experiments/RowList.module.css';
import { useDateRange, useFunnelsQuery, useMessages, useNavigation } from '@/components/hooks';
import { Funnel } from './Funnel';
import { FunnelAddButton } from './FunnelAddButton';

export function FunnelsPage({ websiteId }: { websiteId: string }) {
  const { data, isLoading, error } = useFunnelsQuery({ websiteId });
  const {
    dateRange: { startDate, endDate },
  } = useDateRange();
  const { t, labels } = useMessages();
  const text = useExperimentText();
  const { pathname } = useNavigation();
  const isSharePage = pathname.includes('/share/');

  return (
    <Column gap="2">
      <WebsiteControls
        websiteId={websiteId}
        title={t(labels.funnels)}
        actions={!isSharePage && <FunnelAddButton websiteId={websiteId} />}
      />
      <LoadingPanel data={data} isLoading={isLoading} error={error}>
        {data?.data?.length === 0 && <div className={styles.empty}>{text.noFunnels}</div>}
        {data && (
          <Grid gap="2">
            {data.data?.map((report: any) => (
              <Panel key={report.id}>
                <Funnel {...report} startDate={startDate} endDate={endDate} />
              </Panel>
            ))}
          </Grid>
        )}
      </LoadingPanel>
    </Column>
  );
}
