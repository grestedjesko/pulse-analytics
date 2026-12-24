import { keepPreviousData } from '@tanstack/react-query';
import { DataColumn, DataTable, ListItem, SearchField, Select } from '@umami/react-zen';
import { useState } from 'react';
import { Badge } from '@/components/common/Badge';
import { LoadingPanel } from '@/components/common/LoadingPanel';
import { Pager } from '@/components/common/Pager';
import { Panel } from '@/components/common/Panel';
import { useExperimentText } from '@/components/experiments/hooks';
import { useLocale, useTimezone } from '@/components/hooks';
import { useApi } from '@/components/hooks/useApi';
import type { ExperimentText } from '@/lib/experiments/messages';
import type {
  GenerationRow,
  GenerationHistory as History,
} from '@/queries/sql/business/getGenerationHistory';
import styles from './GenerationHistory.module.css';
import { usePeriod } from './usePeriod';

const ALL = 'all';
const PAGE_SIZE = 20;

function duration(seconds: number | null, text: ExperimentText) {
  if (seconds == null) return '—';
  if (seconds < 60) return `${seconds} ${text.secondsShort}`;

  return `${Math.floor(seconds / 60)} ${text.minutesShort} ${seconds % 60} ${text.secondsShort}`;
}

// A single generation costs a fraction of a cent, so two digits would say 0.00.
const cost = (value: number) =>
  `$${value.toLocaleString(undefined, { minimumFractionDigits: 2, maximumFractionDigits: 4 })}`;

function Status({ row }: { row: GenerationRow }) {
  const text = useExperimentText();

  if (row.status === 'COMPLETED') return <Badge variant="good">{text.done}</Badge>;
  if (row.status === 'FAILED') {
    return (
      <span title={row.failureReason ?? undefined}>
        <Badge variant="danger">{text.statusFailed}</Badge>
      </span>
    );
  }

  return <Badge variant="gray">{text.statusRunning}</Badge>;
}

function Filter({
  label,
  value,
  options,
  onChange,
}: {
  label: string;
  value: string;
  options: { id: string; label: string }[];
  onChange: (value: string) => void;
}) {
  return (
    <Select aria-label={label} value={value} onChange={(next: any) => onChange(String(next))}>
      {[{ id: ALL, label }, ...options].map(option => (
        <ListItem key={option.id} id={option.id}>
          {option.label}
        </ListItem>
      ))}
    </Select>
  );
}

// Every generation of the period, newest first, with filters over the table.
export function GenerationHistory({
  websiteId,
  types,
  models,
}: {
  websiteId: string;
  types: string[];
  models: string[];
}) {
  const text = useExperimentText();
  const { locale } = useLocale();
  const { timezone } = useTimezone();
  const { startAt, endAt } = usePeriod();
  const { get, useQuery } = useApi();
  const [filters, setFilters] = useState({ type: ALL, model: ALL, status: ALL, search: '' });
  const scope = `${startAt}:${endAt}:${JSON.stringify(filters)}`;
  const [{ page, of }, setPage] = useState({ page: 1, of: scope });
  // Another period or filter starts over from the first page.
  const current = of === scope ? page : 1;
  const params = {
    startAt,
    endAt,
    page: current,
    pageSize: PAGE_SIZE,
    ...(filters.type !== ALL && { type: filters.type }),
    ...(filters.model !== ALL && { model: filters.model }),
    ...(filters.status !== ALL && { status: filters.status }),
    ...(filters.search.trim() && { search: filters.search.trim() }),
  };
  const { data, isLoading, isFetching, error } = useQuery<History>({
    queryKey: ['website:generations', { websiteId, ...params }],
    queryFn: () => get(`/websites/${websiteId}/business/generations`, params),
    enabled: !!websiteId,
    placeholderData: keepPreviousData,
  });
  const set = (change: Partial<typeof filters>) => setFilters(old => ({ ...old, ...change }));
  const time = new Intl.DateTimeFormat(locale, {
    day: 'numeric',
    month: 'short',
    hour: '2-digit',
    minute: '2-digit',
    timeZone: timezone,
  });
  const asOptions = (values: string[]) =>
    values.filter(Boolean).map(value => ({ id: value, label: value }));

  return (
    <Panel title={text.generationHistory}>
      <div className={styles.filters}>
        <Filter
          label={text.allTypes}
          value={filters.type}
          options={asOptions(types)}
          onChange={type => set({ type })}
        />
        <Filter
          label={text.allModels}
          value={filters.model}
          options={asOptions(models)}
          onChange={model => set({ model })}
        />
        <Filter
          label={text.anyStatus}
          value={filters.status}
          options={[
            { id: 'COMPLETED', label: text.done },
            { id: 'FAILED', label: text.statusFailed },
          ]}
          onChange={status => set({ status })}
        />
        <SearchField
          value={filters.search}
          onSearch={search => set({ search })}
          delay={400}
          placeholder={text.searchGeneration}
        />
      </div>
      {error && !isFetching ? (
        <p className={styles.empty}>{text.businessUnavailable}</p>
      ) : (
        <LoadingPanel data={data} isLoading={isLoading} isFetching={isFetching} minHeight="200px">
          {data?.count === 0 && <p className={styles.empty}>{text.noGenerations}</p>}
          {!!data?.count && (
            <div className={styles.table}>
              <DataTable data={data.data}>
                <DataColumn id="createdAt" label={text.time} width="130px">
                  {(row: any) => time.format(new Date(row.createdAt))}
                </DataColumn>
                <DataColumn id="model" label={text.model}>
                  {(row: any) => row.model ?? '—'}
                </DataColumn>
                <DataColumn id="type" label={text.type} width="110px">
                  {(row: any) => row.type ?? '—'}
                </DataColumn>
                <DataColumn id="provider" label={text.provider} width="130px">
                  {(row: any) => row.provider ?? '—'}
                </DataColumn>
                <DataColumn id="platform" label={text.dimensionOs} width="120px">
                  {(row: any) => row.platform ?? '—'}
                </DataColumn>
                <DataColumn id="status" label={text.status} width="120px">
                  {(row: any) => <Status row={row} />}
                </DataColumn>
                <DataColumn id="seconds" label={text.duration} align="end" width="130px">
                  {(row: any) => duration(row.seconds, text)}
                </DataColumn>
                <DataColumn id="apiCostUsd" label={text.costShort} align="end" width="110px">
                  {(row: any) => cost(row.apiCostUsd)}
                </DataColumn>
              </DataTable>
            </div>
          )}
          {!!data?.count && (
            <Pager
              page={data.page}
              pageSize={data.pageSize}
              count={data.count}
              onPageChange={next => setPage({ page: next, of: scope })}
            />
          )}
        </LoadingPanel>
      )}
    </Panel>
  );
}
