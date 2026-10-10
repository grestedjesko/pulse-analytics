'use client';
import { Column, DataColumn, DataTable, Grid, Heading, Text } from '@umami/react-zen';
import type { CSSProperties } from 'react';
import { WebsiteControls } from '@/app/(main)/websites/[websiteId]/WebsiteControls';
import { PulseLineChart } from '@/components/charts/PulseLineChart';
import { LoadingPanel } from '@/components/common/LoadingPanel';
import { Panel } from '@/components/common/Panel';
import { useExperimentText } from '@/components/experiments/hooks';
import { useApi } from '@/components/hooks/useApi';
import { useDateParameters } from '@/components/hooks/useDateParameters';
import type { BusinessReport, CohortRow } from '@/queries/sql/business/getBusinessReport';
import styles from './BusinessPage.module.css';

type BusinessResponse = ({ connected: true } & BusinessReport) | { connected: false };

const count = (value: number) => Math.round(value).toLocaleString();
const rub = (value: number) => `${Math.round(value).toLocaleString()} ₽`;
const usd = (value: number) =>
  `$${value.toLocaleString(undefined, { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
const percent = (value: number | null) => (value == null ? '—' : `${value.toFixed(1)}%`);
const ratio = (part: number, whole: number) => (whole ? (part / whole) * 100 : null);

function Tile({ label, value, note }: { label: string; value: string; note?: string }) {
  return (
    <Column gap="1">
      <Text color="muted">{label}</Text>
      <Text size="3xl" weight="bold">
        {value}
      </Text>
      {note && <Text color="muted">{note}</Text>}
    </Column>
  );
}

function Cohorts({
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
          <Heading size="base">{title}</Heading>
          <Text color="muted">{hint}</Text>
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

function Report({ report }: { report: BusinessReport }) {
  const text = useExperimentText();
  const { totals, daily } = report;
  const days = daily.map(row => row.day);
  const churn = daily.map(row => ratio(row.churnedSubscriptions, row.subscriptionsAtStart));
  const repeat = daily.map(row => ratio(row.repeatPayments, row.payments));
  const conversion = daily.map(row => ratio(row.payingActiveUsers, row.activeUsers));
  const churned = daily.reduce((sum, row) => sum + row.churnedSubscriptions, 0);
  const atStart = daily[0]?.subscriptionsAtStart ?? 0;
  const repeats = daily.reduce((sum, row) => sum + row.repeatPayments, 0);
  const sumPayingActive = daily.reduce((sum, row) => sum + row.payingActiveUsers, 0);
  const sumActive = daily.reduce((sum, row) => sum + row.activeUsers, 0);
  const allGenerations = totals.generations + totals.failedGenerations;

  return (
    <Column gap="4">
      <Panel>
        <Column gap="4">
          <Column gap="1">
            <Heading size="lg">{text.business}</Heading>
            <Text color="muted">{text.businessHint}</Text>
          </Column>
          <Grid columns={{ base: '1fr 1fr', md: 'repeat(4, 1fr)' }} gap="4">
            <Tile
              label={text.revenue}
              value={rub(totals.revenue)}
              note={`${text.starsRevenue}: ${rub(totals.starsRevenue)}`}
            />
            <Tile label={text.payments} value={count(totals.payments)} />
            <Tile
              label={text.payers}
              value={count(totals.payers)}
              note={`${text.newPayers}: ${count(totals.newPayers)}`}
            />
            <Tile
              label={text.arppu}
              value={totals.payers ? rub(totals.revenue / totals.payers) : '—'}
            />
            <Tile label={text.registrations} value={count(totals.registrations)} />
            <Tile label={text.activeGenerators} value={count(totals.activeUsers)} />
            <Tile
              label={text.generations}
              value={count(totals.generations)}
              note={`${text.failedGenerations}: ${percent(ratio(totals.failedGenerations, allGenerations))}`}
            />
            <Tile label={text.activeSubscriptions} value={count(totals.activeSubscriptions)} />
            <Tile
              label={text.purchaseConversion}
              value={percent(ratio(sumPayingActive, sumActive))}
            />
            <Tile label={text.repeatPurchases} value={percent(ratio(repeats, totals.payments))} />
            <Tile label={text.churn} value={percent(ratio(churned, atStart))} />
            <Tile
              label={text.apiCost}
              value={usd(totals.apiCostUsd)}
              note={`${text.adSpend}: ${usd(totals.adSpendUsd)}`}
            />
          </Grid>
          <Text color="muted">{`${text.starsRate}: ${report.starsRate.toFixed(2)} ₽`}</Text>
        </Column>
      </Panel>

      {days.length > 1 && (
        <Panel>
          <Grid columns={{ base: '1fr', lg: '1fr 1fr' }} gap="6">
            <PulseLineChart
              title={text.revenue}
              days={days}
              series={[
                { key: 'revenue', name: text.revenue, values: daily.map(row => row.revenue) },
                {
                  key: 'stars',
                  name: text.starsRevenue,
                  values: daily.map(row => row.starsRevenue),
                },
              ]}
              format={rub}
            />
            <PulseLineChart
              title={text.payments}
              days={days}
              series={[
                { key: 'payments', name: text.payments, values: daily.map(row => row.payments) },
                { key: 'payers', name: text.payers, values: daily.map(row => row.payers) },
                {
                  key: 'repeat',
                  name: text.repeatPurchases,
                  values: daily.map(row => row.repeatPayments),
                },
              ]}
              format={count}
            />
            <PulseLineChart
              title={text.people}
              days={days}
              series={[
                {
                  key: 'registrations',
                  name: text.registrations,
                  values: daily.map(row => row.registrations),
                },
                {
                  key: 'active',
                  name: text.activeGenerators,
                  values: daily.map(row => row.activeUsers),
                },
              ]}
              format={count}
            />
            <PulseLineChart
              title={text.generations}
              days={days}
              series={[
                {
                  key: 'generations',
                  name: text.generations,
                  values: daily.map(row => row.generations),
                },
              ]}
              format={count}
            />
            <PulseLineChart
              title={`${text.purchaseConversion} · ${text.repeatPurchases}`}
              days={days}
              series={[
                { key: 'conversion', name: text.purchaseConversion, values: conversion },
                { key: 'repeat', name: text.repeatPurchases, values: repeat },
              ]}
              format={value => `${value.toFixed(1)}%`}
            />
            <PulseLineChart
              title={text.churn}
              days={days}
              series={[{ key: 'churn', name: text.churn, values: churn }]}
              format={value => `${value.toFixed(1)}%`}
            />
          </Grid>
        </Panel>
      )}

      <Grid columns={{ base: '1fr', lg: '1fr 1fr' }} gap="4">
        <Panel>
          <Column gap="3">
            <Heading size="base">{text.byProduct}</Heading>
            <DataTable data={report.products}>
              <DataColumn id="product" label={text.product}>
                {(row: any) => text.productNames[row.product] ?? row.product}
              </DataColumn>
              <DataColumn id="revenue" label={text.revenue} align="end">
                {(row: any) => rub(row.revenue)}
              </DataColumn>
              <DataColumn id="payments" label={text.payments} align="end">
                {(row: any) => count(row.payments)}
              </DataColumn>
              <DataColumn id="payers" label={text.payers} align="end">
                {(row: any) => count(row.payers)}
              </DataColumn>
            </DataTable>
          </Column>
        </Panel>
        <Panel>
          <Column gap="3">
            <Heading size="base">{text.byMethod}</Heading>
            <DataTable data={report.methods}>
              <DataColumn id="method" label={text.method} />
              <DataColumn id="revenue" label={text.revenue} align="end">
                {(row: any) => rub(row.revenue)}
              </DataColumn>
              <DataColumn id="payments" label={text.payments} align="end">
                {(row: any) => count(row.payments)}
              </DataColumn>
            </DataTable>
          </Column>
        </Panel>
        <Panel>
          <Column gap="3">
            <Heading size="base">{text.byGenerationType}</Heading>
            <DataTable data={report.generationTypes}>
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
            </DataTable>
          </Column>
        </Panel>
        <Panel>
          <Column gap="3">
            <Heading size="base">{text.topModels}</Heading>
            <DataTable data={report.models}>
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
            </DataTable>
          </Column>
        </Panel>
      </Grid>

      <Panel>
        <Column gap="3">
          <Heading size="base">{text.bySource}</Heading>
          <DataTable data={report.sources.map(row => ({ ...row, id: row.source ?? '' }))}>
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
              {(row: any) => rub(row.revenue)}
            </DataColumn>
            <DataColumn id="adSpendUsd" label={text.adSpend} align="end">
              {(row: any) => usd(row.adSpendUsd)}
            </DataColumn>
          </DataTable>
        </Column>
      </Panel>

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
    </Column>
  );
}

export function BusinessPage({ websiteId }: { websiteId: string }) {
  const text = useExperimentText();
  const { startAt, endAt, timezone } = useDateParameters();
  const { get, useQuery } = useApi();
  const { data, isLoading, isFetching, error } = useQuery<BusinessResponse>({
    queryKey: ['website:business', { websiteId, startAt, endAt, timezone }],
    queryFn: () => get(`/websites/${websiteId}/business`, { startAt, endAt, timezone }),
    enabled: !!websiteId,
  });

  return (
    <Column gap>
      <WebsiteControls websiteId={websiteId} allowFilter={false} />
      <LoadingPanel data={data} isLoading={isLoading} isFetching={isFetching} error={error}>
        {data?.connected === false ? (
          <Panel>
            <Text color="muted">{text.businessNotConnected}</Text>
          </Panel>
        ) : (
          data?.connected && <Report report={data} />
        )}
      </LoadingPanel>
    </Column>
  );
}
