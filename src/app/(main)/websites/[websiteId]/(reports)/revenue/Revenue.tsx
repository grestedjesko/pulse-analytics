import { Column, Grid, Heading, ListItem, Row, Select } from '@umami/react-zen';
import { useMemo, useState } from 'react';
import { LoadingPanel } from '@/components/common/LoadingPanel';
import { Panel } from '@/components/common/Panel';
import {
  useDateRange,
  useMessages,
  useNavigation,
  useRevenueChartQuery,
  useRevenueStatsQuery,
} from '@/components/hooks';
import { CurrencySelect } from '@/components/input/CurrencySelect';
import { CURRENCY_CONFIG, DEFAULT_CURRENCY } from '@/lib/constants';
import { getItem, setItem } from '@/lib/storage';
import { SessionModal } from '../../sessions/SessionModal';
import { RevenueChart } from './RevenueChart';
import { RevenueMetricsBar } from './RevenueMetricsBar';
import { RevenueMetricsTable } from './RevenueMetricsTable';
import { RevenueSessionsDataTable } from './RevenueSessionsDataTable';

type RevenueChartMode = 'period' | 'cumulative';

export interface RevenueProps {
  websiteId: string;
  startDate: Date;
  endDate: Date;
  unit: string;
}

export function Revenue({ websiteId, startDate, endDate, unit }: RevenueProps) {
  const [currency, setCurrency] = useState(
    getItem(CURRENCY_CONFIG) || process.env.defaultCurrency || DEFAULT_CURRENCY,
  );
  const {
    router,
    query: { revenueChart },
    updateParams,
  } = useNavigation();
  const revenueChartMode: RevenueChartMode =
    revenueChart === 'cumulative' ? 'cumulative' : 'period';

  const handleCurrencyChange = (value: string) => {
    setCurrency(value);
    setItem(CURRENCY_CONFIG, value);
  };

  const handleRevenueChartModeChange = (value: RevenueChartMode) => {
    router.push(updateParams({ revenueChart: value }));
  };

  const { t, labels } = useMessages();
  const { compare } = useDateRange();
  const chartQuery = useRevenueChartQuery(websiteId, currency);
  const statsQuery = useRevenueStatsQuery({ websiteId, currency, compare });
  const data = useMemo(
    () =>
      chartQuery.data && statsQuery.data
        ? { chart: chartQuery.data.chart, total: statsQuery.data }
        : null,
    [chartQuery.data, statsQuery.data],
  );
  const error = chartQuery.error || statsQuery.error;
  const isFetching = chartQuery.isFetching || statsQuery.isFetching;
  const isLoading = chartQuery.isLoading || statsQuery.isLoading;

  return (
    <Column gap>
      <Grid columns="280px" gap>
        <CurrencySelect value={currency} onChange={handleCurrencyChange} />
      </Grid>
      <LoadingPanel data={data} isLoading={isLoading} isFetching={isFetching} error={error}>
        {data && (
          <Column gap>
            <RevenueMetricsBar data={data.total} currency={currency} />
            <Panel>
              <Row justifyContent="end">
                <Select
                  value={revenueChartMode}
                  onChange={value => handleRevenueChartModeChange(value as RevenueChartMode)}
                  popoverProps={{ side: 'bottom', align: 'end' }}
                  buttonProps={{ style: { width: 140 } }}
                >
                  <ListItem id="period">{t(labels.period)}</ListItem>
                  <ListItem id="cumulative">{t(labels.cumulative)}</ListItem>
                </Select>
              </Row>
              <RevenueChart
                data={data.chart}
                mode={revenueChartMode}
                unit={unit}
                minDate={startDate}
                maxDate={endDate}
                currency={currency}
              />
            </Panel>
            <Panel>
              <Heading size="2xl">{t(labels.channels)}</Heading>
              <RevenueMetricsTable
                websiteId={websiteId}
                currency={currency}
                type="channel"
                title={t(labels.channel)}
                totalRevenue={Number(data?.total.sum) || 0}
                enabled
              />
            </Panel>
            <Panel>
              <Heading size="2xl">{t(labels.customers)}</Heading>
              <RevenueSessionsDataTable websiteId={websiteId} currency={currency} />
            </Panel>
          </Column>
        )}
      </LoadingPanel>
      <SessionModal websiteId={websiteId} />
    </Column>
  );
}
