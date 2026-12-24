import { Button, Column, ListItem, Select, Text } from '@umami/react-zen';
import { useState } from 'react';
import { LoadingPanel } from '@/components/common/LoadingPanel';
import { Panel } from '@/components/common/Panel';
import panel from '@/components/common/Panel.module.css';
import { variationColor } from '@/components/experiments/colors';
import { useExperimentResultsQuery, useExperimentText } from '@/components/experiments/hooks';
import { useLocale } from '@/components/hooks';
import { useFormat } from '@/components/hooks/useFormat';
import { useModified } from '@/components/hooks/useModified';
import { useNavigation } from '@/components/hooks/useNavigation';
import { DialogButton } from '@/components/input/DialogButton';
import type { ExperimentText } from '@/lib/experiments/messages';
import {
  bestChallenger,
  buildMetricViews,
  dimensionValues,
  formatChance,
  formatPValue,
  formatUplift,
  hasSampleRatioMismatch,
  type MetricView,
} from '@/lib/experiments/present';
import type { ExperimentDimension } from '@/lib/experiments/rules';
import { ExperimentEditForm, type ExperimentRecord, METRICS_STEP } from '../ExperimentEditForm';
import styles from './ExperimentResults.module.css';
import { MetricsTable } from './MetricsTable';
import { ParticipantsChart } from './ParticipantsChart';

const ALL = 'all';

// Country is left out: too many small slices to read.
const DIMENSION_LABELS = {
  os: 'dimensionOs',
  device: 'dimensionDevice',
} as const satisfies Partial<Record<ExperimentDimension, string>>;

// A challenger this unlikely to beat the control has lost to it.
const LOSER_THRESHOLD = 0.05;

// The primary metric in one sentence: who is ahead, by how much, what to do.
function verdictOf(view: MetricView, finished: boolean, text: ExperimentText) {
  const best = bestChallenger(view);

  if (!best) return [text.verdictEmpty, text.verdictEmptyHint];

  const numbers = `${formatUplift(best.uplift)} ${text.toControl}, ${text.chanceToWin.toLowerCase()} ${formatChance(best.chanceToWin)}.`;
  const [title, hint] = view.leader
    ? [`${best.name || best.key} ${text.verdictLeads}`, text.verdictLeadsHint]
    : (best.chanceToWin ?? 0) <= LOSER_THRESHOLD
      ? [text.verdictControl, text.verdictControlHint]
      : [text.verdictNone, text.verdictNoneHint];

  return [title, `${numbers} ${finished ? text.verdictFinished : hint}`];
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

// One line with the split; the chart and the checks open on demand. A broken
// split is never hidden: it makes every number below worthless.
function Participants({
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
  const [isOpen, setIsOpen] = useState(false);
  const counts = experiment.variations.map(v => exposures.variations[v.key] ?? 0);
  const total = counts.reduce((sum, n) => sum + n, 0);

  return (
    <Panel>
      <div className={styles.participants}>
        <h2 className={panel.title}>{`${text.participants} ${total.toLocaleString()}`}</h2>
        {experiment.variations.map((variation, index) => (
          <span key={variation.key} className={styles.name}>
            <span className={styles.swatch} style={{ background: variationColor(index) }} />
            {variation.name || variation.key}
            <span className={styles.muted}>
              {total
                ? `${counts[index].toLocaleString()} (${((counts[index] / total) * 100).toFixed(1)}%)`
                : 0}
            </span>
          </span>
        ))}
        {total > 0 && (
          <button
            type="button"
            className={styles.toggle}
            aria-expanded={isOpen}
            onClick={() => setIsOpen(!isOpen)}
          >
            {isOpen ? text.hideDetails : text.moreDetails}
          </button>
        )}
      </div>
      {hasSampleRatioMismatch(srm) && (
        <div className={styles.warning} role="alert">
          {text.srmWarning}
        </div>
      )}
      {isOpen && (
        <>
          <ParticipantsChart websiteId={websiteId} experiment={experiment} />
          <div className={styles.muted}>
            {srm != null && !hasSampleRatioMismatch(srm) && (
              <div>{`${text.srm}: ${text.srmOk}, p = ${formatPValue(srm)}`}</div>
            )}
            {exposures.multipleExposures > 0 && (
              <div>{`${text.multipleExposures}: ${exposures.multipleExposures}`}</div>
            )}
          </div>
        </>
      )}
    </Panel>
  );
}

function MetricsPanel({
  websiteId,
  experiment,
  title,
  role,
  views,
  verdict,
  empty,
}: {
  websiteId: string;
  experiment: ExperimentRecord;
  title: string;
  role: 'primary' | 'secondary';
  views: MetricView[];
  verdict?: string[];
  empty: string;
}) {
  const text = useExperimentText();

  return (
    <Panel>
      <div className={styles.metricHead}>
        <div>
          <h2 className={panel.title}>{title}</h2>
          {verdict && (
            <p className={styles.verdict}>
              <strong>{`${verdict[0]}.`}</strong> {verdict[1]}
            </p>
          )}
        </div>
        {experiment.status !== 'completed' && (
          <DialogButton label={text.addMetric} title={experiment.name} width="920px">
            {({ close }) => (
              <ExperimentEditForm
                websiteId={websiteId}
                experiment={experiment}
                initialStep={METRICS_STEP}
                newMetric={role}
                onClose={close}
              />
            )}
          </DialogButton>
        )}
      </div>
      {views.length ? (
        <MetricsTable websiteId={websiteId} experiment={experiment} views={views} />
      ) : (
        <div className={styles.muted}>{empty}</div>
      )}
    </Panel>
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
  const { locale } = useLocale();
  const { formatValue } = useFormat();
  // Kept in the URL (?breakdown=os) so a breakdown can be shared as a link.
  const { query, router, updateParams } = useNavigation();
  const dimension = Object.hasOwn(DIMENSION_LABELS, query.breakdown ?? '')
    ? (query.breakdown as keyof typeof DIMENSION_LABELS)
    : undefined;
  const setBreakdown = (value: string) =>
    router.replace(updateParams({ breakdown: value === ALL ? undefined : value }), {
      scroll: false,
    });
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

  const viewsOf = (value?: string) => buildMetricViews(experiment, snapshot.results, value);
  const views = snapshot ? viewsOf() : [];
  // With a breakdown: the views of every dimension value, largest first.
  const slices =
    snapshot && dimension
      ? dimensionValues(snapshot.results).map(value => ({ value, views: viewsOf(value) }))
      : [];
  const primary = views.filter(view => view.role === 'primary');
  const srm = dimension ? null : (views[0]?.srm ?? null);
  const shared = { websiteId, experiment };

  return (
    <Column gap="2">
      {data?.engineError && <StatsWarning stale />}
      {statsDown && !isFetching && (
        <>
          <StatsWarning />
          <Panel>
            <ParticipantsChart {...shared} showTotals />
          </Panel>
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
            <Participants {...shared} exposures={snapshot.exposures} srm={srm} />
            {dimension ? (
              slices.map(slice => (
                <Panel
                  key={slice.value}
                  title={
                    slice.value === '(unknown)'
                      ? text.unknownValue
                      : formatValue(slice.value, dimension)
                  }
                >
                  {hasSampleRatioMismatch(slice.views[0]?.srm) && (
                    <div className={styles.warning} role="alert">
                      {text.srmWarning}
                    </div>
                  )}
                  <MetricsTable {...shared} views={slice.views} withDetails={false} />
                </Panel>
              ))
            ) : (
              <>
                <MetricsPanel
                  {...shared}
                  title={text.primaryMetrics}
                  role="primary"
                  views={primary}
                  verdict={
                    primary[0] && !primary[0].error
                      ? verdictOf(primary[0], experiment.status === 'completed', text)
                      : undefined
                  }
                  empty={text.noPrimaryMetrics}
                />
                <MetricsPanel
                  {...shared}
                  title={text.secondaryMetrics}
                  role="secondary"
                  views={views.filter(view => view.role !== 'primary')}
                  empty={text.noSecondaryMetrics}
                />
              </>
            )}
          </Column>
        )}
      </LoadingPanel>
      {(snapshot || statsDown) && (
        <div className={styles.toolbar}>
          <Select
            aria-label={text.breakdown}
            value={dimension ?? ALL}
            onChange={(value: any) => setBreakdown(String(value))}
          >
            {[ALL, ...Object.keys(DIMENSION_LABELS)].map(id => (
              <ListItem key={id} id={id}>
                {id === ALL
                  ? text.breakdownAll
                  : `${text.breakdown}: ${text[DIMENSION_LABELS[id]].toLowerCase()}`}
              </ListItem>
            ))}
          </Select>
          <span className={styles.muted}>
            {snapshot &&
              `${text.updated}: ${new Date(snapshot.createdAt).toLocaleString(locale, {
                dateStyle: 'medium',
                timeStyle: 'short',
              })}`}
          </span>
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
        </div>
      )}
    </Column>
  );
}
