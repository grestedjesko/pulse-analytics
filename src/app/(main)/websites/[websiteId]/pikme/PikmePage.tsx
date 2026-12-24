'use client';
import { Column, DataColumn, Grid, Text } from '@umami/react-zen';
import type { ReactElement, ReactNode } from 'react';
import { type BarSeries, StackedBars } from '@/components/charts/StackedBars';
import Link from '@/components/common/Link';
import { LoadingPanel } from '@/components/common/LoadingPanel';
import { Panel } from '@/components/common/Panel';
import { useExperimentText } from '@/components/experiments/hooks';
import { useNavigation } from '@/components/hooks';
import { useApi } from '@/components/hooks/useApi';
import type { ExperimentText } from '@/lib/experiments/messages';
import { OTHER_KEY } from '@/queries/sql/business/constants';
import type { BusinessReport, StackSeries } from '@/queries/sql/business/getBusinessReport';
import { Audience } from './Audience';
import { GenerationHistory } from './GenerationHistory';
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
import styles from './pikme.module.css';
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

type ViewProps = { report: BusinessReport; text: ExperimentText; websiteId: string };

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

// Two charts per row on wide screens; the odd one out goes first and takes a
// whole row.
function Charts({ children }: { children: ReactElement[] }) {
  return (
    <Grid columns={{ base: 'minmax(0, 1fr)', xl: 'repeat(2, minmax(0, 1fr))' }} gap="2">
      {children.map((chart, index) => (
        <div
          key={index}
          style={{
            display: 'grid',
            gridColumn: index === 0 && children.length % 2 ? '1 / -1' : undefined,
          }}
        >
          <Panel height="100%">{chart}</Panel>
        </div>
      ))}
    </Grid>
  );
}

// Charts shared by the summary and the topic pages.
type ChartProps = ViewProps & { actions?: ReactNode };

const daysOf = (report: BusinessReport) => report.daily.map(row => row.day);

const charts = {
  sources: ({ report, text, actions }: ChartProps) => (
    <Parts
      title={text.signups}
      report={report}
      text={text}
      parts={stackSeries(report.stacks.sources, text)}
      format={count}
      actions={actions}
    />
  ),
  models: ({ report, text, actions }: ChartProps) => (
    <Parts
      title={text.generationsTitle}
      report={report}
      text={text}
      parts={stackSeries(report.stacks.models, text)}
      format={count}
      actions={actions}
    />
  ),
  revenue: ({ report, text, actions }: ChartProps) => (
    <Parts
      title={text.revenue}
      report={report}
      text={text}
      parts={revenueParts(report, text)}
      format={money}
      actions={actions}
    />
  ),
  active: ({ report, text, actions }: ChartProps) => (
    <SingleBars
      title={text.subscriptionsPerDay}
      report={report}
      pick={row => row.subscriptionsAtStart}
      actions={actions}
    />
  ),
  growth: ({ report, text, actions }: ChartProps) => (
    <SingleBars
      title={text.newSubscriptions}
      report={report}
      pick={row => row.newSubscriptions}
      actions={actions}
    />
  ),
  churn: ({ report, text, actions }: ChartProps) => (
    <SingleBars
      title={text.expiredPerDay}
      report={report}
      pick={row => row.churnedSubscriptions}
      actions={actions}
    />
  ),
};

function Parts({
  title,
  report,
  text,
  parts,
  format,
  actions,
}: {
  title: string;
  report: BusinessReport;
  text: ExperimentText;
  parts: BarSeries[];
  format: (value: number) => string;
  actions?: ReactNode;
}) {
  if (!parts.some(part => part.values.some(value => value > 0))) {
    return <Text color="muted">{`${title}: ${text.noDataForPeriod}`}</Text>;
  }

  return (
    <StackedBars
      title={title}
      days={daysOf(report)}
      series={parts}
      format={format}
      totalLabel={text.total}
      actions={actions}
    />
  );
}

function SingleBars({
  title,
  report,
  pick,
  format = count,
  actions,
}: {
  title: string;
  report: BusinessReport;
  pick: (row: BusinessReport['daily'][number]) => number;
  format?: (value: number) => string;
  actions?: ReactNode;
}) {
  return (
    <StackedBars
      title={title}
      days={daysOf(report)}
      series={[{ key: 'value', name: title, values: report.daily.map(pick) }]}
      format={format}
      actions={actions}
    />
  );
}

// Subscription renewals, repeat payments made by hand and first payments.
function revenueParts({ daily }: BusinessReport, text: ExperimentText) {
  return [
    {
      key: 'renewals',
      name: text.renewals,
      values: daily.map(row => row.renewalRevenue),
      payments: sum(daily, row => row.renewalPayments),
    },
    {
      key: 'topups',
      name: text.topups,
      values: daily.map(row => Math.max(0, row.revenue - row.newRevenue - row.renewalRevenue)),
      payments: sum(daily, row => row.repeatPayments - row.renewalPayments),
    },
    {
      key: 'new',
      name: text.newBuyers,
      values: daily.map(row => row.newRevenue),
      payments: sum(daily, row => row.payments - row.repeatPayments),
    },
  ];
}

const SUMMARY_METRICS = [
  'revenue',
  'registrations',
  'generations',
  'subscriptions',
  'churn',
] as const;
type SummaryMetric = (typeof SUMMARY_METRICS)[number];

// The tiles are the menu of the page: one picks the chart below. The choice is
// kept in the URL (?metric=), so a link opens the same chart.
function Summary({ report, text, websiteId }: ViewProps) {
  const { query, router, updateParams, renderUrl } = useNavigation();
  const picked: SummaryMetric = SUMMARY_METRICS.includes(query.metric as SummaryMetric)
    ? (query.metric as SummaryMetric)
    : 'revenue';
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
  const churnChange = pointsChange(churnOf(last), churnOf(previous), text.pp);
  const totalOf = (pick: (row: (typeof daily)[number]) => number) => ({
    value: sum(last, pick),
    change: relativeChange(sum(last, pick), sum(previous, pick)),
  });
  const revenue = totalOf(row => row.revenue);
  const registrations = totalOf(row => row.registrations);
  const generations = totalOf(row => row.generations);

  const tiles: Record<SummaryMetric, Kpi> = {
    revenue: { label: text.revenue, value: money(revenue.value), change: revenue.change },
    registrations: {
      label: text.registrations,
      value: count(registrations.value),
      change: registrations.change,
    },
    generations: {
      label: text.generations,
      value: count(generations.value),
      change: generations.change,
    },
    subscriptions: {
      label: text.activeSubscriptions,
      value: count(totals.activeSubscriptions),
      change: relativeChange(totals.activeSubscriptions, last[0]?.subscriptionsAtStart ?? 0),
    },
    churn: {
      label: text.churn,
      value: percent(churnOf(last)),
      change: churnChange && { ...churnChange, reverse: true },
    },
  };

  const more = (path: string) => (
    <Link
      className={styles.more}
      href={renderUrl(`/websites/${websiteId}/${path}`, { metric: undefined })}
    >
      {text.moreDetails}
    </Link>
  );
  const props = { report, text, websiteId };

  return (
    <>
      <Kpis
        items={SUMMARY_METRICS.map(id => ({
          ...tiles[id],
          selected: id === picked,
          onSelect: () =>
            router.replace(updateParams({ metric: id === 'revenue' ? undefined : id }), {
              scroll: false,
            }),
        }))}
      />
      <Panel>
        {picked === 'revenue' && charts.revenue({ ...props, actions: more('revenue') })}
        {picked === 'registrations' && charts.sources({ ...props, actions: more('sources') })}
        {picked === 'generations' && charts.models({ ...props, actions: more('generations') })}
        {picked === 'subscriptions' && charts.active({ ...props, actions: more('subscriptions') })}
        {picked === 'churn' && charts.churn({ ...props, actions: more('subscriptions') })}
      </Panel>
    </>
  );
}

function Revenue(props: ViewProps) {
  const { report, text } = props;
  const { totals } = report;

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
        ]}
        note={`${text.starsRevenue}: ${money(totals.starsRevenue)}. ${text.starsRate}: ${report.starsRate.toFixed(2)}${CURRENCY_SYMBOL ? ` ${CURRENCY_SYMBOL}` : ''}`}
      />
      <Panel>{charts.revenue(props)}</Panel>
      <Table
        title={text.revenueParts}
        description={text.revenuePartsHint}
        data={revenueParts(report, text).map(part => ({
          id: part.key,
          name: part.name,
          revenue: part.values.reduce((all, value) => all + value, 0),
          payments: part.payments,
        }))}
      >
        <DataColumn id="name" label={text.type} />
        <DataColumn id="revenue" label={text.revenue} align="end">
          {(row: any) => money(row.revenue)}
        </DataColumn>
        <DataColumn id="share" label={text.trafficShare} align="end">
          {(row: any) => percent(ratio(row.revenue, totals.revenue))}
        </DataColumn>
        <DataColumn id="payments" label={text.payments} align="end">
          {(row: any) => count(row.payments)}
        </DataColumn>
        <DataColumn id="average" label={text.averagePayment} align="end">
          {(row: any) => (row.payments ? money(row.revenue / row.payments) : '—')}
        </DataColumn>
      </Table>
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

function Subscriptions(props: ViewProps) {
  const { report, text } = props;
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
        {charts.active(props)}
        {charts.growth(props)}
        {charts.churn(props)}
      </Charts>
    </>
  );
}

function Users({ report, text }: ViewProps) {
  const { totals, daily } = report;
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
        <SingleBars title={text.activeGenerators} report={report} pick={row => row.activeUsers} />
        <SingleBars
          title={text.purchaseConversion}
          report={report}
          pick={row => ratio(row.payingActiveUsers, row.activeUsers) ?? 0}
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

function Sources(props: ViewProps) {
  const { report, text } = props;

  return (
    <>
      <Kpis
        items={[
          { label: text.registrations, value: count(report.totals.registrations) },
          { label: text.adSpend, value: usd(report.totals.adSpendUsd) },
        ]}
      />
      <Panel>{charts.sources(props)}</Panel>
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

function Generations(props: ViewProps) {
  const { report, text, websiteId } = props;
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
      <Panel>{charts.models(props)}</Panel>
      <GenerationHistory
        websiteId={websiteId}
        types={report.generationTypes.map(row => row.type)}
        models={report.models.map(row => row.model)}
      />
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
                <Body report={data} text={text} websiteId={websiteId} />
              </Column>
            )
          )}
        </LoadingPanel>
      )}
      {view === 'users' && <Audience websiteId={websiteId} />}
    </Column>
  );
}
