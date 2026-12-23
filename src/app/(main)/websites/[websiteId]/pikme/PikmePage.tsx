'use client';
import { Column, DataColumn, Grid, Text } from '@umami/react-zen';
import type { ReactElement } from 'react';
import { type BarSeries, StackedBars } from '@/components/charts/StackedBars';
import { LoadingPanel } from '@/components/common/LoadingPanel';
import { Panel } from '@/components/common/Panel';
import { useExperimentText } from '@/components/experiments/hooks';
import { useApi } from '@/components/hooks/useApi';
import type { ExperimentText } from '@/lib/experiments/messages';
import { OTHER_KEY } from '@/queries/sql/business/constants';
import type { BusinessReport, StackSeries } from '@/queries/sql/business/getBusinessReport';
import { Audience } from './Audience';
import { PageBar } from './PageBar';
import {
  Cohorts,
  CURRENCY_SYMBOL,
  count,
  type Kpi,
  Kpis,
  money,
  percent,
  ratio,
  sum,
  Table,
  usd,
} from './parts';
import { usePeriod } from './usePeriod';

// PIKME pages: one report from the app database (/business, cached for five
// minutes on the server); each page shows only its own topic, so every number
// lives in exactly one place. The summary always looks at the last
// SUMMARY_DAYS days and compares the last 30 with the 30 before.

type BusinessResponse = ({ connected: true } & BusinessReport) | { connected: false };

export type PikmeView =
  | 'summary'
  | 'revenue'
  | 'subscriptions'
  | 'users'
  | 'retention'
  | 'sources'
  | 'generations';

type ViewProps = { report: BusinessReport; text: ExperimentText };

const SUMMARY_DAYS = 120;
const PERIOD = 30;

const asPercent = (value: number) => `${Math.round(value * 10) / 10}%`;

function relativeChange(current: number, previous: number): Kpi['change'] {
  if (!previous) return undefined;
  const value = Math.round(((current - previous) / previous) * 100);
  return { value, label: `${Math.abs(value)}%` };
}

function pointsChange(
  current: number | null,
  previous: number | null,
  unit: string,
): Kpi['change'] {
  if (current == null || previous == null) return undefined;
  const value = Math.round((current - previous) * 10) / 10;
  return { value, label: `${Math.abs(value).toFixed(1)} ${unit}` };
}

function stackSeries(stacks: StackSeries[], text: ExperimentText): BarSeries[] {
  return stacks.map(item => ({
    key: item.key ?? '',
    name: item.key === OTHER_KEY ? text.otherSeries : (item.key ?? text.noSource),
    values: item.values,
    other: item.key === OTHER_KEY,
  }));
}

// Two charts per row on wide screens; `wide` takes a whole row, and so does a
// last chart left alone in its row.
function Charts({
  children,
  wide = [],
}: {
  children: ReactElement | ReactElement[];
  wide?: number[];
}) {
  const list = Array.isArray(children) ? children : [children];
  let column = 0;
  return (
    <Grid columns={{ base: 'minmax(0, 1fr)', xl: 'repeat(2, minmax(0, 1fr))' }} gap="2">
      {list.map((chart, index) => {
        const alone = column === 0 && index === list.length - 1;
        const full = wide.includes(index) || alone;
        column = full ? 0 : (column + 1) % 2;
        return (
          <div key={index} style={{ display: 'grid', gridColumn: full ? '1 / -1' : undefined }}>
            <Panel height="100%">{chart}</Panel>
          </div>
        );
      })}
    </Grid>
  );
}

// Charts shared by the summary and the topic pages.
const charts = {
  sources: ({ report, text }: ViewProps) => (
    <StackedBars
      title={text.signupsBySource}
      days={report.daily.map(row => row.day)}
      series={stackSeries(report.stacks.sources, text)}
      format={count}
      totalLabel={text.total}
    />
  ),
  models: ({ report, text }: ViewProps) => (
    <StackedBars
      title={text.generationsByModel}
      days={report.daily.map(row => row.day)}
      series={stackSeries(report.stacks.models, text)}
      format={count}
      totalLabel={text.total}
    />
  ),
  revenue: ({ report, text }: ViewProps) => (
    <StackedBars
      title={text.revenueNewRepeat}
      days={report.daily.map(row => row.day)}
      series={[
        { key: 'new', name: text.newBuyers, values: report.daily.map(row => row.newRevenue) },
        {
          key: 'repeat',
          name: text.repeatBuyers,
          values: report.daily.map(row => row.revenue - row.newRevenue),
        },
      ]}
      format={money}
      totalLabel={text.total}
    />
  ),
  growth: ({ report, text }: ViewProps) => (
    <StackedBars
      title={text.subscriptionGrowth}
      days={report.daily.map(row => row.day)}
      series={[
        {
          key: 'new',
          name: text.newSubscriptions,
          values: report.daily.map(row => row.newSubscriptions),
        },
      ]}
      format={count}
    />
  ),
  churn: ({ report, text }: ViewProps) => (
    <StackedBars
      title={text.churn}
      days={report.daily.map(row => row.day)}
      series={[
        {
          key: 'expired',
          name: text.expiredSubscriptions,
          values: report.daily.map(row => row.churnedSubscriptions),
        },
      ]}
      format={count}
    />
  ),
};

function Summary({ report, text }: ViewProps) {
  const { daily, totals } = report;
  const last = daily.slice(-PERIOD);
  const previous = daily.slice(-2 * PERIOD, -PERIOD);
  const churnOf = (days: typeof daily) =>
    days.length
      ? ratio(
          sum(days, row => row.churnedSubscriptions),
          days[0].subscriptionsAtStart,
        )
      : null;
  const totalOf = (days: typeof daily, pick: (row: (typeof daily)[number]) => number) =>
    sum(days, pick);

  const churnChange = pointsChange(churnOf(last), churnOf(previous), text.pp);

  const items: Kpi[] = [
    {
      label: text.revenue,
      value: money(totalOf(last, row => row.revenue)),
      change: relativeChange(
        totalOf(last, row => row.revenue),
        totalOf(previous, row => row.revenue),
      ),
    },
    {
      label: text.registrations,
      value: count(totalOf(last, row => row.registrations)),
      change: relativeChange(
        totalOf(last, row => row.registrations),
        totalOf(previous, row => row.registrations),
      ),
    },
    {
      label: text.generations,
      value: count(totalOf(last, row => row.generations)),
      change: relativeChange(
        totalOf(last, row => row.generations),
        totalOf(previous, row => row.generations),
      ),
    },
    {
      label: text.activeSubscriptions,
      value: count(totals.activeSubscriptions),
      change: relativeChange(totals.activeSubscriptions, last[0]?.subscriptionsAtStart ?? 0),
    },
    {
      label: text.churn,
      value: percent(churnOf(last)),
      change: churnChange && { ...churnChange, reverse: true },
    },
  ];

  return (
    <>
      <Kpis items={items} lead />
      <Charts wide={[0]}>
        {charts.revenue({ report, text })}
        {charts.sources({ report, text })}
        {charts.models({ report, text })}
        {charts.growth({ report, text })}
        {charts.churn({ report, text })}
      </Charts>
    </>
  );
}

function Revenue({ report, text }: ViewProps) {
  const { totals, daily } = report;
  const repeats = sum(daily, row => row.repeatPayments);

  return (
    <>
      <Kpis
        items={[
          { label: text.payments, value: count(totals.payments) },
          { label: text.payers, value: count(totals.payers) },
          { label: text.newPayers, value: count(totals.newPayers) },
          {
            label: text.arppu,
            value: totals.payers ? money(totals.revenue / totals.payers) : '—',
          },
          { label: text.repeatPurchases, value: percent(ratio(repeats, totals.payments)) },
        ]}
        note={`${text.starsRevenue}: ${money(totals.starsRevenue)}. ${text.starsRate}: ${report.starsRate.toFixed(2)}${CURRENCY_SYMBOL ? ` ${CURRENCY_SYMBOL}` : ''}`}
      />
      <Charts>{charts.revenue({ report, text })}</Charts>
      <Grid columns={{ base: 'minmax(0, 1fr)', lg: 'repeat(2, minmax(0, 1fr))' }} gap="2">
        <Table title={text.byProduct} data={report.products}>
          <DataColumn id="product" label={text.product}>
            {(row: any) => text.productNames[row.product] ?? row.product}
          </DataColumn>
          <DataColumn id="revenue" label={text.revenue} align="end">
            {(row: any) => money(row.revenue)}
          </DataColumn>
          <DataColumn id="payments" label={text.payments} align="end">
            {(row: any) => count(row.payments)}
          </DataColumn>
          <DataColumn id="payers" label={text.payers} align="end">
            {(row: any) => count(row.payers)}
          </DataColumn>
        </Table>
        <Table title={text.byMethod} data={report.methods}>
          <DataColumn id="method" label={text.method} />
          <DataColumn id="revenue" label={text.revenue} align="end">
            {(row: any) => money(row.revenue)}
          </DataColumn>
          <DataColumn id="payments" label={text.payments} align="end">
            {(row: any) => count(row.payments)}
          </DataColumn>
        </Table>
      </Grid>
    </>
  );
}

function Subscriptions({ report, text }: ViewProps) {
  const { daily } = report;
  const churned = sum(daily, row => row.churnedSubscriptions);

  return (
    <>
      <Kpis
        items={[
          { label: text.newSubscriptions, value: count(sum(daily, row => row.newSubscriptions)) },
          { label: text.expiredSubscriptions, value: count(churned) },
          {
            label: text.churn,
            value: percent(ratio(churned, daily[0]?.subscriptionsAtStart ?? 0)),
          },
        ]}
      />
      <Charts>
        {charts.growth({ report, text })}
        {charts.churn({ report, text })}
      </Charts>
    </>
  );
}

function Users({ report, text }: ViewProps) {
  const { totals, daily } = report;
  const days = daily.map(row => row.day);
  const conversion = ratio(
    sum(daily, row => row.payingActiveUsers),
    sum(daily, row => row.activeUsers),
  );

  return (
    <>
      <Kpis
        items={[
          { label: text.registrations, value: count(totals.registrations) },
          { label: text.activeGenerators, value: count(totals.activeUsers) },
          { label: text.purchaseConversion, value: percent(conversion) },
        ]}
      />
      <Charts>
        <StackedBars
          title={text.activeGenerators}
          days={days}
          series={[
            {
              key: 'active',
              name: text.activeGenerators,
              values: daily.map(row => row.activeUsers),
            },
          ]}
          format={count}
        />
        <StackedBars
          title={text.purchaseConversion}
          days={days}
          series={[
            {
              key: 'conversion',
              name: text.purchaseConversion,
              values: daily.map(row => ratio(row.payingActiveUsers, row.activeUsers) ?? 0),
            },
          ]}
          format={asPercent}
        />
      </Charts>
    </>
  );
}

function Retention({ report, text }: ViewProps) {
  return (
    <>
      <Cohorts
        title={text.cohortsRegistration}
        hint={text.cohortsRegistrationHint}
        rows={report.cohorts.registration}
        depth={report.cohorts.depth}
      />
      <Cohorts
        title={text.cohortsPaying}
        hint={text.cohortsPayingHint}
        rows={report.cohorts.paying}
        depth={report.cohorts.depth}
      />
    </>
  );
}

function Sources({ report, text }: ViewProps) {
  return (
    <>
      <Kpis
        items={[
          { label: text.registrations, value: count(report.totals.registrations) },
          { label: text.adSpend, value: usd(report.totals.adSpendUsd) },
        ]}
      />
      <Charts>{charts.sources({ report, text })}</Charts>
      <Table
        title={text.bySource}
        data={report.sources.map(row => ({ ...row, id: row.source ?? '' }))}
      >
        <DataColumn id="source" label={text.source}>
          {(row: any) => row.source ?? text.noSource}
        </DataColumn>
        <DataColumn id="registrations" label={text.registrations} align="end">
          {(row: any) => count(row.registrations)}
        </DataColumn>
        <DataColumn id="payers" label={text.payers} align="end">
          {(row: any) => count(row.payers)}
        </DataColumn>
        <DataColumn id="revenue" label={text.revenue} align="end">
          {(row: any) => money(row.revenue)}
        </DataColumn>
        <DataColumn id="adSpendUsd" label={text.adSpend} align="end">
          {(row: any) => usd(row.adSpendUsd)}
        </DataColumn>
      </Table>
    </>
  );
}

function Generations({ report, text }: ViewProps) {
  const { totals } = report;
  const all = totals.generations + totals.failedGenerations;

  return (
    <>
      <Kpis
        items={[
          { label: text.failedGenerations, value: percent(ratio(totals.failedGenerations, all)) },
          { label: text.apiCost, value: usd(totals.apiCostUsd) },
        ]}
      />
      <Charts>{charts.models({ report, text })}</Charts>
      <Grid columns={{ base: 'minmax(0, 1fr)', lg: 'repeat(2, minmax(0, 1fr))' }} gap="2">
        <Table title={text.byGenerationType} data={report.generationTypes}>
          <DataColumn id="type" label={text.type} />
          <DataColumn id="completed" label={text.done} align="end">
            {(row: any) => count(row.completed)}
          </DataColumn>
          <DataColumn id="failed" label={text.failRate} align="end">
            {(row: any) => percent(ratio(row.failed, row.completed + row.failed))}
          </DataColumn>
          <DataColumn id="apiCostUsd" label={text.apiCost} align="end">
            {(row: any) => usd(row.apiCostUsd)}
          </DataColumn>
        </Table>
        <Table title={text.topModels} data={report.models}>
          <DataColumn id="model" label={text.model} />
          <DataColumn id="completed" label={text.done} align="end">
            {(row: any) => count(row.completed)}
          </DataColumn>
          <DataColumn id="failed" label={text.failRate} align="end">
            {(row: any) => percent(ratio(row.failed, row.completed + row.failed))}
          </DataColumn>
          <DataColumn id="apiCostUsd" label={text.apiCost} align="end">
            {(row: any) => usd(row.apiCostUsd)}
          </DataColumn>
        </Table>
      </Grid>
    </>
  );
}

// `figure` is the number a page is about, shown next to its name. Pages with
// several equal numbers have none.
const VIEWS: Record<
  PikmeView,
  {
    title: (text: ExperimentText) => string;
    figure?: (report: BusinessReport) => string;
    Body: (props: ViewProps) => ReactElement;
  }
> = {
  summary: { title: t => t.summary, Body: Summary },
  revenue: { title: t => t.revenue, figure: r => money(r.totals.revenue), Body: Revenue },
  subscriptions: {
    title: t => t.subscriptions,
    figure: r => count(r.totals.activeSubscriptions),
    Body: Subscriptions,
  },
  users: { title: t => t.users, Body: Users },
  retention: { title: t => t.retention, Body: Retention },
  sources: { title: t => t.sources, Body: Sources },
  generations: {
    title: t => t.generationsTitle,
    figure: r => count(r.totals.generations),
    Body: Generations,
  },
};

export function PikmePage({ websiteId, view }: { websiteId: string; view: PikmeView }) {
  const text = useExperimentText();
  const isSummary = view === 'summary';
  // The summary ignores the period buttons: a fixed window of whole days ending
  // today, so the range stays the same all day and the server cache can hit.
  const { startAt, endAt, timezone } = usePeriod(isSummary ? `${SUMMARY_DAYS - 1}day` : undefined);
  const { get, useQuery } = useApi();
  const { data, isLoading, isFetching, error } = useQuery<BusinessResponse>({
    queryKey: ['website:business', { websiteId, startAt, endAt, timezone }],
    queryFn: () => get(`/websites/${websiteId}/business`, { startAt, endAt, timezone }),
    enabled: !!websiteId,
  });
  const { title, figure, Body } = VIEWS[view];

  return (
    <Column gap="2">
      <PageBar
        title={title(text)}
        figure={data?.connected ? figure?.(data) : undefined}
        description={isSummary ? `${text.last30}, ${text.vsPrevious}` : undefined}
        withPeriod={!isSummary}
      />
      {error && !isFetching ? (
        <Panel>
          <Column gap="1">
            <Text size="lg">{text.businessUnavailable}</Text>
            <Text color="muted">{text.businessUnavailableHint}</Text>
          </Column>
        </Panel>
      ) : (
        <LoadingPanel data={data} isLoading={isLoading} isFetching={isFetching}>
          {data?.connected === false ? (
            <Panel>
              <Text color="muted">{text.businessNotConnected}</Text>
            </Panel>
          ) : (
            data?.connected && (
              <Column gap="2">
                <Body report={data} text={text} />
              </Column>
            )
          )}
        </LoadingPanel>
      )}
      {view === 'users' && <Audience websiteId={websiteId} />}
    </Column>
  );
}
