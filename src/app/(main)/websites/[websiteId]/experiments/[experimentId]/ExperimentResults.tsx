import { Button, Column, Heading, Icon, Row, Text } from '@umami/react-zen';
import { Play } from 'lucide-react';
import { useState } from 'react';
import Link from '@/components/common/Link';
import { LoadingPanel } from '@/components/common/LoadingPanel';
import { Panel } from '@/components/common/Panel';
import {
  useExperimentResultsQuery,
  useExperimentText,
  useVariationRecordingsQuery,
} from '@/components/experiments/hooks';
import { useModified } from '@/components/hooks/useModified';
import { useNavigation } from '@/components/hooks/useNavigation';
import { AlertTriangle, RefreshCw } from '@/components/icons';
import { DialogButton } from '@/components/input/DialogButton';
import {
  buildMetricViews,
  hasSampleRatioMismatch,
  type MetricView,
  type VariationView,
} from '@/lib/experiments/present';
import type { ExperimentRecord } from '../ExperimentEditForm';
import styles from './ExperimentResults.module.css';

const ROLE_ORDER = { primary: 0, secondary: 1, guardrail: 2 };

const seriesColor = (index: number) => `var(--series-${(index % 4) + 1})`;

const percent = (value: number | null | undefined, digits = 2) =>
  value == null ? '—' : `${(value * 100).toFixed(digits)}%`;

const signedPercent = (value: number | null | undefined) =>
  value == null ? '—' : `${value > 0 ? '+' : ''}${(value * 100).toFixed(2)}%`;

function chance(value: number | null) {
  if (value == null) return '—';
  if (value < 0.001) return '< 0.1%';
  if (value > 0.999) return '> 99.9%';
  return percent(value, 1);
}

// Better or worse than control, taking "lower is better" metrics into account.
function verdict(view: MetricView, variation: VariationView) {
  if (!variation.significant || variation.uplift == null) return null;
  const better = view.inverse ? variation.uplift < 0 : variation.uplift > 0;
  return better ? 'good' : 'bad';
}

function IntervalBar({
  variation,
  view,
  range,
}: {
  variation: VariationView;
  view: MetricView;
  range: number;
}) {
  const width = 200;
  const x = (v: number) => ((v + range) / (2 * range)) * width;

  if (!variation.ci || variation.uplift == null) return null;

  const [lo, hi] = variation.ci;
  const tone = verdict(view, variation);
  const fill = tone === 'good' ? 'var(--good)' : tone === 'bad' ? 'var(--bad)' : 'var(--neutral)';

  return (
    <svg className={styles.interval} width={width} height={24} role="img">
      <title>{`${signedPercent(variation.uplift)} [${signedPercent(lo)}, ${signedPercent(hi)}]`}</title>
      <line x1={x(0)} x2={x(0)} y1={0} y2={24} stroke="var(--grid)" strokeWidth={1} />
      <rect
        x={x(Math.max(lo, -range))}
        y={8}
        width={Math.max(2, x(Math.min(hi, range)) - x(Math.max(lo, -range)))}
        height={8}
        rx={4}
        fill={fill}
        opacity={0.35}
      />
      <circle cx={x(variation.uplift)} cy={12} r={4} fill={fill} />
    </svg>
  );
}

function MetricTable({ view }: { view: MetricView }) {
  const text = useExperimentText();
  const range =
    Math.max(
      0.05,
      ...view.variations.flatMap(v => (v.ci ? [Math.abs(v.ci[0]), Math.abs(v.ci[1])] : [])),
    ) * 1.1;

  return (
    <div className={styles.tableWrap}>
      <table className={styles.table}>
        <thead>
          <tr>
            <th>{text.variation}</th>
            <th>{text.participants}</th>
            <th>{view.kind === 'mean' ? text.meanPerParticipant : text.conversionRate}</th>
            <th>{text.delta}</th>
            <th>{text.chanceToWin}</th>
            <th>{text.credibleInterval}</th>
            <th />
            <th>{text.significant}</th>
          </tr>
        </thead>
        <tbody>
          {view.variations.map((variation, index) => {
            const tone = verdict(view, variation);
            return (
              <tr key={variation.key}>
                <td>
                  <Row alignItems="center" gap="2">
                    <span className={styles.swatch} style={{ background: seriesColor(index) }} />
                    <Text>{variation.name}</Text>
                    {variation.isControl && <Text color="muted">({text.control})</Text>}
                  </Row>
                </td>
                <td>{variation.users?.toLocaleString() ?? '—'}</td>
                <td>
                  {view.kind === 'mean'
                    ? (variation.conversionRate?.toFixed(2) ?? '—')
                    : percent(variation.conversionRate)}
                  {view.kind !== 'mean' && (
                    <Text color="muted">
                      {' '}
                      {variation.value?.toLocaleString()} / {variation.users?.toLocaleString()}
                    </Text>
                  )}
                </td>
                <td className={tone ? styles[tone] : undefined}>
                  {variation.isControl ? '—' : signedPercent(variation.uplift)}
                </td>
                <td>{variation.isControl ? '—' : chance(variation.chanceToWin)}</td>
                <td>
                  {variation.isControl || !variation.ci
                    ? '—'
                    : `[${signedPercent(variation.ci[0])}, ${signedPercent(variation.ci[1])}]`}
                </td>
                <td>
                  {!variation.isControl && (
                    <IntervalBar variation={variation} view={view} range={range} />
                  )}
                </td>
                <td className={tone ? styles[tone] : undefined}>
                  {variation.isControl ? '—' : variation.significant ? text.yes : text.no}
                </td>
              </tr>
            );
          })}
        </tbody>
      </table>
    </div>
  );
}

function FunnelChart({ view }: { view: MetricView }) {
  return (
    <div className={styles.funnel}>
      {view.steps.map((step, stepIndex) => (
        <div key={step.id} className={styles.funnelStep}>
          <div className={styles.funnelBars}>
            {step.variations.map((variation, index) => (
              <div
                key={variation.key}
                className={styles.funnelBar}
                title={`${variation.name}: ${percent(variation.conversionRate)} (${variation.value} / ${variation.users})`}
                style={{
                  height: `${Math.max(1, (variation.conversionRate ?? 0) * 100)}%`,
                  background: seriesColor(index),
                }}
              />
            ))}
          </div>
          <Text weight="bold">
            {stepIndex + 1}. {step.name}
          </Text>
          {step.variations.map(variation => (
            <Text key={variation.key} color="muted">
              {variation.name}: {percent(variation.conversionRate, 1)}
            </Text>
          ))}
        </div>
      ))}
    </div>
  );
}

function VariationRecordings({
  websiteId,
  experimentId,
  variation,
}: {
  websiteId: string;
  experimentId: string;
  variation: string;
}) {
  const text = useExperimentText();
  const { renderUrl } = useNavigation();
  const { data, isLoading, isFetching, error } = useVariationRecordingsQuery(
    websiteId,
    experimentId,
    variation,
  );
  const recordings: { id: string; distinctId: string; startedAt: string }[] = data?.data ?? [];

  return (
    <LoadingPanel data={data} isLoading={isLoading} isFetching={isFetching} error={error}>
      {recordings.length === 0 ? (
        <Text color="muted">{text.noRecordings}</Text>
      ) : (
        <Column gap="2">
          {recordings.map(recording => (
            <Link
              key={recording.id}
              href={renderUrl(`/websites/${websiteId}/replays/${recording.id}`)}
            >
              <Row alignItems="center" gap="3">
                <Icon size="sm">
                  <Play />
                </Icon>
                <Text weight="bold">{recording.distinctId}</Text>
                <Text color="muted">{new Date(recording.startedAt).toLocaleString()}</Text>
              </Row>
            </Link>
          ))}
        </Column>
      )}
    </LoadingPanel>
  );
}

function Exposures({
  websiteId,
  experiment,
  exposures,
  srm,
}: {
  websiteId: string;
  experiment: ExperimentRecord;
  exposures: { variations: Record<string, number>; multipleExposures: number };
  srm: number | null;
}) {
  const text = useExperimentText();
  const counts = experiment.variations.map(v => exposures.variations[v.key] ?? 0);
  const total = counts.reduce((sum, n) => sum + n, 0);

  return (
    <Column gap="3">
      <Row alignItems="baseline" gap="3">
        <Heading size="lg">{text.exposures}</Heading>
        <Text size="lg" weight="bold">
          {total.toLocaleString()}
        </Text>
      </Row>
      <div className={styles.shareBar}>
        {counts.map((count, index) => (
          <div
            key={experiment.variations[index].key}
            title={`${experiment.variations[index].name}: ${count}`}
            style={{ flex: count || 0.0001, background: seriesColor(index) }}
          />
        ))}
      </div>
      <Row gap="5" wrap="wrap">
        {experiment.variations.map((variation, index) => (
          <Row key={variation.key} alignItems="center" gap="2">
            <span className={styles.swatch} style={{ background: seriesColor(index) }} />
            <Text>
              {variation.name}: {counts[index].toLocaleString()} (
              {total ? percent(counts[index] / total, 1) : '—'})
            </Text>
            <DialogButton
              variant="quiet"
              icon={<Play />}
              label={text.recordings}
              title={`${text.recordings}: ${variation.name}`}
              width="560px"
            >
              {() => (
                <VariationRecordings
                  websiteId={websiteId}
                  experimentId={experiment.id}
                  variation={variation.key}
                />
              )}
            </DialogButton>
          </Row>
        ))}
        {exposures.multipleExposures > 0 && (
          <Text color="muted">
            {text.multipleExposures}: {exposures.multipleExposures}
          </Text>
        )}
      </Row>
      {hasSampleRatioMismatch(srm) && (
        <Row alignItems="center" gap="2">
          <Icon>
            <AlertTriangle />
          </Icon>
          <Text weight="bold">{text.srmWarning}</Text>
          <Text color="muted">p = {srm?.toExponential(1)}</Text>
        </Row>
      )}
    </Column>
  );
}

export function ExperimentResults({
  websiteId,
  experiment,
}: {
  websiteId: string;
  experiment: ExperimentRecord;
}) {
  const text = useExperimentText();
  const [refresh, setRefresh] = useState(0);
  const { touch } = useModified();
  const { data, isLoading, isFetching, error } = useExperimentResultsQuery(
    websiteId,
    experiment.id,
    refresh,
  );
  const snapshot = data?.snapshot;

  if (!isLoading && !error && !snapshot) {
    return (
      <Panel>
        <Text color="muted">{text.noResultsYet}</Text>
      </Panel>
    );
  }

  const views = snapshot
    ? buildMetricViews(experiment, snapshot.results).sort(
        (a, b) => ROLE_ORDER[a.role] - ROLE_ORDER[b.role],
      )
    : [];
  const total = snapshot
    ? Object.values(snapshot.exposures.variations as Record<string, number>).reduce(
        (sum, n) => sum + n,
        0,
      )
    : 0;

  return (
    <div className={styles.root}>
      <LoadingPanel data={data} isLoading={isLoading} isFetching={isFetching} error={error}>
        {snapshot && (
          <Column gap="4">
            <Row justifyContent="space-between" alignItems="center">
              <Text color="muted">
                {text.updated}: {new Date(snapshot.createdAt).toLocaleString()} · {text.engine}
              </Text>
              <Button
                onPress={() => {
                  // Reload the experiment too, so metric names match the new results.
                  touch('experiments');
                  setRefresh(Date.now());
                }}
                isDisabled={isFetching}
              >
                <Icon size="sm">
                  <RefreshCw />
                </Icon>
                <Text>{text.refresh}</Text>
              </Button>
            </Row>
            <Panel>
              <Exposures
                websiteId={websiteId}
                experiment={experiment}
                exposures={snapshot.exposures}
                srm={views[0]?.srm ?? null}
              />
            </Panel>
            {total === 0 && <Text color="muted">{text.noParticipantsYet}</Text>}
            {total > 0 && views.length === 0 && <Text color="muted">{text.noMetrics}</Text>}
            {views.map(view => (
              <Panel key={view.id}>
                <Column gap="3">
                  <Row alignItems="baseline" gap="3">
                    <Heading size="lg">{view.name}</Heading>
                    <Text color="muted">
                      {text[view.role]}
                      {view.inverse ? ` · ${text.lowerIsBetter}` : ''}
                    </Text>
                  </Row>
                  {view.error ? (
                    <Text color="muted">{view.error}</Text>
                  ) : (
                    <>
                      <MetricTable view={view} />
                      {view.kind === 'funnel' && <FunnelChart view={view} />}
                    </>
                  )}
                </Column>
              </Panel>
            ))}
          </Column>
        )}
      </LoadingPanel>
    </div>
  );
}
