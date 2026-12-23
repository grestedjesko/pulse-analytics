import { Box, Button, Column, ListItem, Row, Select, Text } from '@umami/react-zen';
import { Fragment } from 'react';
import Link from '@/components/common/Link';
import { LoadingPanel } from '@/components/common/LoadingPanel';
import { Panel } from '@/components/common/Panel';
import panel from '@/components/common/Panel.module.css';
import { variationColor } from '@/components/experiments/colors';
import {
  useExperimentResultsQuery,
  useExperimentText,
  useVariationRecordingsQuery,
} from '@/components/experiments/hooks';
import { useFormat } from '@/components/hooks/useFormat';
import { useModified } from '@/components/hooks/useModified';
import { useNavigation } from '@/components/hooks/useNavigation';
import { DialogButton } from '@/components/input/DialogButton';
import { ChangeLabel } from '@/components/metrics/ChangeLabel';
import {
  buildMetricViews,
  dimensionValues,
  formatChance,
  formatPValue,
  hasSampleRatioMismatch,
  type MetricView,
  type VariationView,
} from '@/lib/experiments/present';
import type { ExperimentDimension } from '@/lib/experiments/rules';
import type { ExperimentRecord } from '../ExperimentEditForm';
import { DailyCharts } from './DailyCharts';
import styles from './ExperimentResults.module.css';

const ROLE_ORDER = { primary: 0, secondary: 1, guardrail: 2 };

const ALL = 'all';

// Country is left out: too many small slices to read.
const DIMENSION_LABELS = {
  os: 'dimensionOs',
  device: 'dimensionDevice',
} as const satisfies Partial<Record<ExperimentDimension, string>>;

// A challenger this unlikely to beat the control has lost to it.
const LOSER_THRESHOLD = 0.05;

const percent = (value: number | null | undefined, digits = 2) =>
  value == null ? '—' : `${(value * 100).toFixed(digits)}%`;

const signedPercent = (value: number | null | undefined) =>
  value == null ? '—' : `${value > 0 ? '+' : ''}${(value * 100).toFixed(2)}%`;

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
  const width = 240;
  const x = (v: number) => ((v + range) / (2 * range)) * width;

  if (!variation.ci || variation.uplift == null) return null;

  const [lo, hi] = variation.ci;
  const tone = verdict(view, variation);
  const fill =
    tone === 'good'
      ? 'var(--zen-status-success)'
      : tone === 'bad'
        ? 'var(--zen-status-error)'
        : 'var(--series-control)';

  return (
    <svg className={styles.interval} width={width} height={24} role="img">
      <title>{`${signedPercent(variation.uplift)} [${signedPercent(lo)}, ${signedPercent(hi)}]`}</title>
      <line x1={x(0)} x2={x(0)} y1={0} y2={24} stroke="var(--zen-border-strong)" strokeWidth={1} />
      <rect
        x={x(Math.max(lo, -range))}
        y={9}
        width={Math.max(2, x(Math.min(hi, range)) - x(Math.max(lo, -range)))}
        height={6}
        rx={3}
        fill={fill}
        opacity={0.3}
      />
      <circle
        cx={x(variation.uplift)}
        cy={12}
        r={5}
        fill={fill}
        stroke="var(--block)"
        strokeWidth={2}
      />
    </svg>
  );
}

// The uplift; gray until the interval leaves zero out.
function Delta({ view, variation }: { view: MetricView; variation: VariationView }) {
  const text = useExperimentText();

  if (variation.uplift == null) return '—';

  return (
    <>
      <ChangeLabel
        value={variation.significant ? variation.uplift : 0}
        reverseColors={view.inverse}
      >
        {signedPercent(variation.uplift)}
      </ChangeLabel>
      <div className={styles.sub}>
        {variation.significant ? text.isSignificant : text.notSignificant}
      </div>
    </>
  );
}

// The primary metric in one block: who is ahead, by how much, what to do next.
function Verdict({
  view,
  srm,
  finished,
}: {
  view: MetricView;
  srm: number | null;
  finished: boolean;
}) {
  const text = useExperimentText();
  const best = view.variations
    .filter(v => !v.isControl && v.chanceToWin != null)
    .sort((a, b) => (b.chanceToWin ?? 0) - (a.chanceToWin ?? 0))[0];
  const controlWins = !!best && (best.chanceToWin ?? 0) <= LOSER_THRESHOLD;
  const [title, hint] = !best
    ? [text.verdictEmpty, text.verdictEmptyHint]
    : view.leader
      ? [`${best.name || best.key} ${text.verdictLeads}`, text.verdictLeadsHint]
      : controlWins
        ? [text.verdictControl, text.verdictControlHint]
        : [text.verdictNone, text.verdictNoneHint];

  return (
    <section className={styles.verdict}>
      <div>
        <div className={styles.verdictSoft}>{`${text.onMetric} «${view.name}»`}</div>
        <h2 className={styles.verdictTitle}>{title}</h2>
      </div>
      {best && (
        <div className={styles.verdictFigures}>
          <div>
            <div className={styles.verdictFigure}>{signedPercent(best.uplift)}</div>
            <div className={styles.verdictSoft}>{`${best.name || best.key} ${text.toControl}`}</div>
          </div>
          <div>
            <div className={styles.verdictFigure}>{formatChance(best.chanceToWin)}</div>
            <div className={styles.verdictSoft}>{text.chanceToWin}</div>
          </div>
        </div>
      )}
      <div className={styles.verdictSoft}>
        {hasSampleRatioMismatch(srm) ? text.srmWarning : finished ? text.verdictFinished : hint}
      </div>
    </section>
  );
}

function MetricTable({ view }: { view: MetricView }) {
  const text = useExperimentText();
  const range =
    Math.max(
      0.05,
      ...view.variations.flatMap(v => (v.ci ? [Math.abs(v.ci[0]), Math.abs(v.ci[1])] : [])),
    ) * 1.1;
  // Only a frequentist engine returns p-values.
  const hasPValue = view.variations.some(v => !v.isControl && v.pValue != null);

  return (
    <div className={styles.tableWrap}>
      <table className={styles.table}>
        <thead>
          <tr>
            <th>{text.variation}</th>
            <th>{view.kind === 'mean' ? text.meanPerParticipant : text.conversionRate}</th>
            <th>{text.delta}</th>
            <th>{text.chanceToWin}</th>
            {hasPValue && <th>p-value</th>}
            <th>{text.credibleInterval}</th>
          </tr>
        </thead>
        <tbody>
          {view.variations.map((variation, index) => (
            <tr key={variation.key}>
              <td>
                <div className={styles.name}>
                  <span className={styles.swatch} style={{ background: variationColor(index) }} />
                  <div>
                    <div>{variation.name || variation.key}</div>
                    {variation.isControl && variation.name !== text.control && (
                      <div className={styles.sub}>{text.control}</div>
                    )}
                    {view.leader === variation.key && (
                      <div className={styles.sub}>{text.leader}</div>
                    )}
                  </div>
                </div>
              </td>
              <td>
                <div className={styles.rate}>
                  {view.kind === 'mean'
                    ? (variation.conversionRate?.toFixed(2) ?? '—')
                    : percent(variation.conversionRate)}
                </div>
                <div className={styles.sub}>
                  {view.kind === 'mean'
                    ? `${text.participants}: ${variation.users?.toLocaleString() ?? '—'}`
                    : `${variation.value?.toLocaleString() ?? '—'} / ${variation.users?.toLocaleString() ?? '—'}`}
                </div>
              </td>
              {variation.isControl ? (
                <td colSpan={hasPValue ? 4 : 3} />
              ) : (
                <>
                  <td>
                    <Delta view={view} variation={variation} />
                  </td>
                  <td>
                    {formatChance(variation.chanceToWin)}
                    {variation.chanceToWin != null && (
                      <div className={styles.meter} aria-hidden>
                        <div style={{ width: `${variation.chanceToWin * 100}%` }} />
                      </div>
                    )}
                  </td>
                  {hasPValue && (
                    <td>{variation.pValue == null ? '—' : formatPValue(variation.pValue)}</td>
                  )}
                  <td>
                    <IntervalBar variation={variation} view={view} range={range} />
                    <div className={styles.sub}>
                      {variation.ci
                        ? `${signedPercent(variation.ci[0])} … ${signedPercent(variation.ci[1])}`
                        : '—'}
                    </div>
                  </td>
                </>
              )}
            </tr>
          ))}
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
                  background: variationColor(index),
                }}
              />
            ))}
          </div>
          <div>
            {stepIndex + 1}. {step.name}
          </div>
          {step.variations.map((variation, index) => (
            <div key={variation.key} className={styles.funnelRow}>
              <span className={styles.swatch} style={{ background: variationColor(index) }} />
              <span className={styles.muted}>{variation.name}</span>
              <b>{percent(variation.conversionRate, 1)}</b>
            </div>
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
                <Text>{recording.distinctId}</Text>
                <Text color="muted">{new Date(recording.startedAt).toLocaleString()}</Text>
              </Row>
            </Link>
          ))}
        </Column>
      )}
    </LoadingPanel>
  );
}

function SrmLine({ srm }: { srm: number | null }) {
  const text = useExperimentText();

  if (srm == null) return null;

  const mismatch = hasSampleRatioMismatch(srm);

  return mismatch ? (
    <div className={styles.warning} role="alert">
      <span>{text.srmWarning}</span>
      <span>p = {formatPValue(srm)}</span>
    </div>
  ) : (
    <div className={styles.muted}>{`${text.srm}: ${text.srmOk}, p = ${formatPValue(srm)}`}</div>
  );
}

function StatsWarning({ stale }: { stale?: boolean }) {
  const text = useExperimentText();

  return (
    <div className={styles.warning} role="alert">
      <strong>{text.statsUnavailable}</strong>
      <span>{text.statsUnavailableHint}</span>
      {stale && <span>{text.statsStale}</span>}
    </div>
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
    <Column gap="4">
      <div>
        <h2 className={panel.title}>{text.participants}</h2>
        <div className={styles.count}>{total.toLocaleString()}</div>
      </div>
      <div className={styles.shareBar}>
        {counts.map((count, index) => (
          <div
            key={experiment.variations[index].key}
            title={`${experiment.variations[index].name}: ${count}`}
            style={{ flex: count || 0.0001, background: variationColor(index) }}
          />
        ))}
      </div>
      <div className={styles.share}>
        {experiment.variations.map((variation, index) => (
          <Fragment key={variation.key}>
            <span className={styles.swatch} style={{ background: variationColor(index) }} />
            <span>{variation.name || variation.key}</span>
            <span>{counts[index].toLocaleString()}</span>
            <span className={styles.muted}>{total ? percent(counts[index] / total, 1) : '—'}</span>
            <DialogButton
              variant="quiet"
              size="sm"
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
          </Fragment>
        ))}
      </div>
      {exposures.multipleExposures > 0 && (
        <div className={styles.muted}>
          {text.multipleExposures}: {exposures.multipleExposures}
        </div>
      )}
      <SrmLine srm={srm} />
    </Column>
  );
}

function SliceHeading({
  dimension,
  value,
  srm,
}: {
  dimension: ExperimentDimension;
  value: string;
  srm: number | null;
}) {
  const text = useExperimentText();
  const { formatValue } = useFormat();

  return (
    <Row alignItems="center" gap="3" wrap="wrap">
      <Text size="base">
        {value === '(unknown)' ? text.unknownValue : formatValue(value, dimension)}
      </Text>
      <SrmLine srm={srm} />
    </Row>
  );
}

export function ExperimentResults({
  websiteId,
  experiment,
  refresh,
  onRefresh,
}: {
  websiteId: string;
  experiment: ExperimentRecord;
  refresh: number;
  onRefresh: (refresh: number) => void;
}) {
  const text = useExperimentText();
  // Kept in the URL (?breakdown=os) so a breakdown can be shared as a link.
  const { query, router, updateParams } = useNavigation();
  const dimension = Object.hasOwn(DIMENSION_LABELS, query.breakdown ?? '')
    ? (query.breakdown as keyof typeof DIMENSION_LABELS)
    : undefined;
  const breakdown = dimension ?? ALL;
  const setBreakdown = (value: string) =>
    router.replace(updateParams({ breakdown: value === ALL ? undefined : value }));
  const { touch } = useModified();
  const { data, isLoading, isFetching, error } = useExperimentResultsQuery(
    websiteId,
    experiment.id,
    refresh,
    dimension,
  );
  const snapshot = data?.snapshot;
  // The stats service is down and there is no saved snapshot to fall back on.
  const statsDown = (error as { code?: string } | null)?.code === 'stats-engine';

  if (!isLoading && !error && !snapshot) {
    return (
      <Panel>
        <Text color="muted">{text.noResultsYet}</Text>
      </Panel>
    );
  }

  const viewsOf = (value?: string) =>
    buildMetricViews(experiment, snapshot.results, value).sort(
      (a, b) => ROLE_ORDER[a.role] - ROLE_ORDER[b.role],
    );
  const views = snapshot ? viewsOf() : [];
  // With a breakdown: the views of every dimension value, largest first.
  const slices =
    snapshot && dimension
      ? dimensionValues(snapshot.results).map(value => ({ value, views: viewsOf(value) }))
      : [];
  const primary = views.find(view => view.role === 'primary');
  const srm = dimension ? null : (views[0]?.srm ?? null);
  const total = snapshot
    ? Object.values(snapshot.exposures.variations as Record<string, number>).reduce(
        (sum, n) => sum + n,
        0,
      )
    : 0;

  return (
    <Column gap="2">
      <div className={styles.toolbar}>
        <Box minWidth="220px">
          <Select
            aria-label={text.breakdown}
            value={breakdown}
            onChange={(value: any) => setBreakdown(String(value))}
          >
            {[ALL, ...Object.keys(DIMENSION_LABELS)].map(id => (
              <ListItem key={id} id={id}>
                {id === ALL ? text.breakdownAll : text[DIMENSION_LABELS[id]]}
              </ListItem>
            ))}
          </Select>
        </Box>
        {(snapshot || statsDown) && (
          <Row alignItems="center" gap="3" wrap="wrap">
            {snapshot && (
              <Text color="muted">
                {text.updated}: {new Date(snapshot.createdAt).toLocaleString()}
              </Text>
            )}
            <Button
              onPress={() => {
                // Reload the experiment too, so metric names match the new results.
                touch('experiments');
                onRefresh(Date.now());
              }}
              isDisabled={isFetching}
            >
              {text.refresh}
            </Button>
          </Row>
        )}
      </div>
      {data?.engineError && <StatsWarning stale />}
      {statsDown && !isFetching && (
        <>
          <StatsWarning />
          <DailyCharts websiteId={websiteId} experiment={experiment} showTotals />
        </>
      )}
      <LoadingPanel
        data={data}
        isLoading={isLoading}
        isFetching={isFetching}
        error={statsDown ? null : error}
      >
        {snapshot && (
          <Column gap="2">
            <div className={styles.answer}>
              {primary && !primary.error && !dimension && (
                <Verdict view={primary} srm={srm} finished={experiment.status === 'completed'} />
              )}
              <Panel>
                <Exposures
                  websiteId={websiteId}
                  experiment={experiment}
                  exposures={snapshot.exposures}
                  srm={srm}
                />
              </Panel>
            </div>
            {total > 0 && !dimension && (
              <DailyCharts websiteId={websiteId} experiment={experiment} />
            )}
            {total === 0 && <Text color="muted">{text.noParticipantsYet}</Text>}
            {total > 0 && views.length === 0 && <Text color="muted">{text.noMetrics}</Text>}
            {views.map(view => (
              <Panel key={view.id}>
                <Column gap="5">
                  <div className={styles.metricHead}>
                    <h2 className={panel.title}>{view.name}</h2>
                    <span className={styles.muted}>
                      {view.inverse
                        ? `${text[view.role]}, ${text.lowerIsBetter.toLowerCase()}`
                        : text[view.role]}
                    </span>
                  </div>
                  {view.error ? (
                    <Text color="muted">{view.error}</Text>
                  ) : dimension ? (
                    slices.map(slice => {
                      const sliceView = slice.views.find(v => v.id === view.id);
                      return (
                        sliceView && (
                          <Column key={slice.value} gap="2">
                            <SliceHeading
                              dimension={dimension}
                              value={slice.value}
                              srm={sliceView.srm}
                            />
                            <MetricTable view={sliceView} />
                          </Column>
                        )
                      );
                    })
                  ) : (
                    <>
                      <MetricTable view={view} />
                      {view.kind === 'funnel' && <FunnelChart view={view} />}
                    </>
                  )}
                </Column>
              </Panel>
            ))}
            {total > 0 && <Text color="muted">{text.engine}</Text>}
          </Column>
        )}
      </LoadingPanel>
    </Column>
  );
}
