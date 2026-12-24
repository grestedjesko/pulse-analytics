import { Fragment, useState } from 'react';
import { PulseLineChart } from '@/components/charts/PulseLineChart';
import { LoadingPanel } from '@/components/common/LoadingPanel';
import { variationColor } from '@/components/experiments/colors';
import { useExperimentDailyQuery, useExperimentText } from '@/components/experiments/hooks';
import { useTimezone } from '@/components/hooks/useTimezone';
import { buildDailySeries } from '@/lib/experiments/daily';
import {
  formatChance,
  formatPValue,
  formatUplift,
  type MetricView,
  type VariationView,
} from '@/lib/experiments/present';
import type { ExperimentRecord } from '../ExperimentEditForm';
import styles from './ExperimentResults.module.css';

// All metrics of one role in one table: a group of rows per metric, a row per
// variation, and the intervals of the whole table on one shared scale, so they
// can be compared at a glance. Color appears only when a result is significant.

const COLUMNS = 6;
// A wild interval of a small sample must not flatten all the others.
const MAX_RANGE = 1.5;
const MIN_RANGE = 0.05;

const percent = (value: number | null | undefined, digits = 2) =>
  value == null ? '—' : `${(value * 100).toFixed(digits)}%`;

// Better or worse than control, taking "lower is better" metrics into account.
function toneOf(view: MetricView, variation: VariationView) {
  if (!variation.significant || variation.uplift == null) return undefined;
  const better = view.inverse ? variation.uplift < 0 : variation.uplift > 0;
  return better ? styles.good : styles.bad;
}

function rangeOf(views: MetricView[]) {
  const edges = views.flatMap(view => view.variations.flatMap(v => (v.ci ?? []).map(Math.abs)));

  return Math.min(Math.max(MIN_RANGE, ...edges) * 1.1, MAX_RANGE);
}

// The largest round step (1, 2 or 5 times a power of ten) that leaves room for
// its label at the edges.
function tickOf(range: number) {
  const limit = range * 0.8;
  const power = 10 ** Math.floor(Math.log10(limit));

  return ([5, 2, 1].find(step => step * power <= limit) ?? 1) * power;
}

const place = (value: number, range: number) =>
  `${((Math.min(Math.max(value, -range), range) + range) / (2 * range)) * 100}%`;

const formatTick = (tick: number) =>
  tick === 0 ? '0' : `${tick > 0 ? '+' : ''}${Number((tick * 100).toPrecision(2))}%`;

function Interval({
  view,
  variation,
  range,
}: {
  view: MetricView;
  variation: VariationView;
  range: number;
}) {
  const tick = tickOf(range);
  const { ci, uplift } = variation;

  return (
    <div className={`${styles.interval} ${toneOf(view, variation) ?? ''}`}>
      {[-tick, 0, tick].map(value => (
        <span
          key={value}
          className={value === 0 ? styles.zero : styles.tick}
          style={{ left: place(value, range) }}
        />
      ))}
      {ci && uplift != null && (
        <>
          <span
            className={styles.range}
            style={{
              left: place(ci[0], range),
              right: `calc(100% - ${place(ci[1], range)})`,
            }}
          />
          <span className={styles.dot} style={{ left: place(uplift, range) }} />
        </>
      )}
    </div>
  );
}

function FunnelSteps({ view }: { view: MetricView }) {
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
          <div>{`${stepIndex + 1}. ${step.name}`}</div>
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

// Behind "Details": exact interval bounds and how the metric moved day by day.
function Details({
  websiteId,
  experiment,
  view,
}: {
  websiteId: string;
  experiment: ExperimentRecord;
  view: MetricView;
}) {
  const text = useExperimentText();
  const { timezone } = useTimezone();
  const { data, isLoading, isFetching, error } = useExperimentDailyQuery(
    websiteId,
    experiment.id,
    timezone,
    view.id,
  );
  const series = data
    ? buildDailySeries(experiment.variations, data.days, data.metric?.type ?? null)
    : null;

  return (
    <div className={styles.details}>
      <dl className={styles.facts}>
        {view.variations
          .filter(variation => !variation.isControl && variation.ci)
          .map(variation => (
            <div key={variation.key}>
              <dt>{`${text.credibleInterval}, ${variation.name || variation.key}`}</dt>
              <dd>
                {`${formatUplift(variation.ci?.[0])} … ${formatUplift(variation.ci?.[1])}`}
                {variation.pValue != null && `, p = ${formatPValue(variation.pValue)}`}
              </dd>
            </div>
          ))}
      </dl>
      <LoadingPanel data={data} isLoading={isLoading} isFetching={isFetching} error={error}>
        {series &&
          (series.days.length < 2 ? (
            <div className={styles.muted}>{text.needTwoDays}</div>
          ) : (
            <PulseLineChart
              title={`${view.kind === 'mean' ? text.meanPerParticipant : text.conversionRate} (${text.cumulative})`}
              days={series.days}
              series={series.metric.map((item, index) => ({
                ...item,
                color: variationColor(index),
              }))}
              format={v => (series.kind === 'mean' ? v.toFixed(2) : percent(v, 1))}
            />
          ))}
      </LoadingPanel>
      {view.kind === 'funnel' && <FunnelSteps view={view} />}
    </div>
  );
}

export function MetricsTable({
  websiteId,
  experiment,
  views,
  withDetails = true,
}: {
  websiteId: string;
  experiment: ExperimentRecord;
  views: MetricView[];
  withDetails?: boolean;
}) {
  const text = useExperimentText();
  const [opened, setOpened] = useState<string | null>(null);
  const range = rangeOf(views);
  const tick = tickOf(range);
  const kinds = {
    rate: text.conversionRate,
    mean: text.meanPerParticipant,
    funnel: text.metricFunnel,
  };
  const isKnown = (id: string) => (experiment.metrics ?? []).some(metric => metric.id === id);

  return (
    <div className={styles.tableWrap}>
      <table className={`${styles.table} ${styles.metrics}`}>
        <thead>
          <tr>
            <th>{text.metric}</th>
            <th>{text.variation}</th>
            <th>{text.value}</th>
            <th>{text.delta}</th>
            <th>{text.chanceToWin}</th>
            <th>
              <div className={styles.scale} aria-hidden>
                {[-tick, 0, tick].map(value => (
                  <span key={value} style={{ left: place(value, range) }}>
                    {formatTick(value)}
                  </span>
                ))}
              </div>
            </th>
          </tr>
        </thead>
        {views.map(view => (
          <tbody key={view.id}>
            {view.error ? (
              <tr>
                <td>{view.name}</td>
                <td colSpan={COLUMNS - 1} className={styles.muted}>
                  {view.error}
                </td>
              </tr>
            ) : (
              view.variations.map((variation, index) => (
                <tr key={variation.key}>
                  {index === 0 && (
                    <td rowSpan={view.variations.length} className={styles.metric}>
                      <div>{view.name}</div>
                      <div className={styles.sub}>
                        {view.inverse
                          ? `${kinds[view.kind]}, ${text.lowerIsBetter.toLowerCase()}`
                          : kinds[view.kind]}
                      </div>
                      {withDetails && isKnown(view.id) && (
                        <button
                          type="button"
                          className={styles.toggle}
                          aria-expanded={opened === view.id}
                          onClick={() => setOpened(opened === view.id ? null : view.id)}
                        >
                          {opened === view.id ? text.hideDetails : text.moreDetails}
                        </button>
                      )}
                    </td>
                  )}
                  <td>
                    <span className={styles.name}>
                      <span
                        className={styles.swatch}
                        style={{ background: variationColor(index) }}
                      />
                      {variation.name || variation.key}
                    </span>
                  </td>
                  <td>
                    <div>
                      {view.kind === 'mean'
                        ? (variation.conversionRate?.toFixed(2) ?? '—')
                        : percent(variation.conversionRate)}
                    </div>
                    <div className={styles.sub}>
                      {view.kind === 'mean'
                        ? (variation.users?.toLocaleString() ?? '—')
                        : `${variation.value?.toLocaleString() ?? '—'} / ${variation.users?.toLocaleString() ?? '—'}`}
                    </div>
                  </td>
                  <td className={toneOf(view, variation)}>
                    {!variation.isControl && (
                      <span className={styles.tone}>{formatUplift(variation.uplift)}</span>
                    )}
                  </td>
                  <td className={toneOf(view, variation)}>
                    {!variation.isControl && (
                      <span className={styles.chance}>{formatChance(variation.chanceToWin)}</span>
                    )}
                  </td>
                  <td>
                    <Interval view={view} variation={variation} range={range} />
                  </td>
                </tr>
              ))
            )}
            {opened === view.id && (
              <tr>
                <td colSpan={COLUMNS}>
                  <Fragment key={view.id}>
                    <Details websiteId={websiteId} experiment={experiment} view={view} />
                  </Fragment>
                </td>
              </tr>
            )}
          </tbody>
        ))}
      </table>
    </div>
  );
}
