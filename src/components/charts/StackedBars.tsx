'use client';
import { type PointerEvent, type ReactNode, useEffect, useMemo, useRef, useState } from 'react';
import { useElementWidth } from '@/components/hooks/useElementWidth';
import { useLocale } from '@/components/hooks/useLocale';
import plot from './Plot.module.css';
import styles from './StackedBars.module.css';

// Parts of a total over time, stacked in columns that touch each other, so the
// shape of the period reads at once. Hover a column for its values, drag the
// strip under the plot to pick the visible days, and switch parts on and off
// with the chips below, which also carry the sums of the visible days. Color
// follows the position in `series`, so hiding a part never repaints the others;
// `other: true` is the neutral gray. `days` are calendar days ("2026-10-05")
// or, for shorter steps, local times ("2026-10-05T14:30").

export interface BarSeries {
  key: string;
  name: string;
  values: number[];
  other?: boolean;
}

const PAD_TOP = 18;
const PLOT_HEIGHT = 260;
const AXIS_HEIGHT = 26;
const NAV_HEIGHT = 52;
const HANDLE = 4;
// A column never takes more than this part of the plot, for one-day ranges.
const MAX_BAR_SHARE = 0.25;
const PALETTE = 5;
const MIN_DAYS = 7;
// Ranges up to this many days show whole, longer ones get the navigator.
const NAVIGATOR_FROM = 45;
const DEFAULT_WINDOW = 30;

const slotOf = (series: BarSeries, index: number) =>
  series.other ? 'rest' : `${(index % PALETTE) + 1}`;

const isTime = (day: string | undefined) => !!day?.includes('T');
const asDate = (day: string) => new Date(isTime(day) ? day : `${day}T00:00:00`);
const TIME = { hour: '2-digit', minute: '2-digit' } as const;

// A rounded top close to the highest bar, so the plot is not half empty.
// Small counts stay on whole numbers (an even top keeps the middle line whole).
function niceMax(value: number) {
  if (value <= 0) return 1;
  if (value <= 10) return Math.ceil(value / 2) * 2;
  const power = 10 ** Math.floor(Math.log10(value));
  return (
    [1, 1.2, 1.5, 2, 2.5, 3, 4, 5, 6, 8, 10]
      .map(step => step * power)
      .find(step => step >= value) ?? value
  );
}

// Edges sit on whole pixels, so no seam shows between neighbours.
function Columns({
  days,
  series,
  colors,
  width,
  height,
  max,
  dimmed,
}: {
  days: number[];
  series: BarSeries[];
  colors: string[];
  width: number;
  height: number;
  max: number;
  dimmed?: number | null;
}) {
  const slot = width / days.length;
  const inset = Math.max(0, (slot - width * MAX_BAR_SHARE) / 2);

  return (
    <g shapeRendering="crispEdges">
      {days.map((day, column) => {
        const left = Math.round(column * slot + inset);
        const right = Math.round((column + 1) * slot - inset);
        let sum = 0;
        return (
          <g key={day} opacity={dimmed != null && dimmed !== column ? 0.45 : 1}>
            {series.map((item, row) => {
              const bottom = height - (sum / max) * height;
              sum += item.values[day] ?? 0;
              const top = height - (sum / max) * height;
              return bottom > top ? (
                <rect
                  key={item.key}
                  x={left}
                  y={top}
                  width={Math.max(right - left, 1)}
                  height={bottom - top}
                  fill={colors[row]}
                />
              ) : null;
            })}
          </g>
        );
      })}
    </g>
  );
}

export function StackedBars({
  title,
  days,
  series,
  format,
  totalLabel,
  subtitle,
  timeZone,
  actions,
}: {
  title: string;
  days: string[];
  series: BarSeries[];
  format: (value: number) => string;
  // Shown as the last tooltip row when more than one series is visible.
  totalLabel?: string;
  // In place of the visible range under the title.
  subtitle?: string;
  // For times: the zone to show them in, the browser's by default.
  timeZone?: string;
  // At the top right.
  actions?: ReactNode;
}) {
  const { locale } = useLocale();
  const [plotRef, width] = useElementWidth();
  const total = days.length;
  const timed = isTime(days[0]);
  const hasNavigator = !timed && total >= NAVIGATOR_FROM;
  const [range, setRange] = useState<[number, number]>([0, total]);
  const [hidden, setHidden] = useState<Set<string>>(new Set());
  const [hover, setHover] = useState<number | null>(null);
  const drag = useRef<{ mode: 'left' | 'right' | 'move'; x: number; from: [number, number] }>(null);

  // New data (another range): show the last month, or everything if short.
  const firstDay = days[0];
  useEffect(() => {
    setRange(hasNavigator ? [Math.max(total - DEFAULT_WINDOW, 0), total] : [0, total]);
  }, [total, hasNavigator, firstDay]);

  const [start, end] = range;
  const colors = series.map((item, index) => `var(--stack-${slotOf(item, index)})`);
  const visible = series.filter(item => !hidden.has(item.key));
  const visibleColors = colors.filter((_, index) => !hidden.has(series[index].key));
  const shown = useMemo(
    () => Array.from({ length: Math.max(Math.min(end, total) - start, 0) }, (_, i) => start + i),
    [start, end, total],
  );
  const all = useMemo(() => Array.from({ length: total }, (_, i) => i), [total]);
  const stackOf = (day: number) => visible.reduce((sum, item) => sum + (item.values[day] ?? 0), 0);
  const sumOf = (item: BarSeries) => shown.reduce((sum, day) => sum + (item.values[day] ?? 0), 0);
  const shownTotal = visible.reduce((sum, item) => sum + sumOf(item), 0);
  const max = niceMax(Math.max(0, ...shown.map(stackOf)));
  const navMax = Math.max(1, ...all.map(stackOf));

  const dayLabel = new Intl.DateTimeFormat(locale, { day: 'numeric', month: 'short' });
  const tickLabel = timed ? new Intl.DateTimeFormat(locale, { ...TIME, timeZone }) : dayLabel;
  const yearDay = new Intl.DateTimeFormat(locale, {
    day: 'numeric',
    month: 'short',
    year: 'numeric',
  });
  const fullDay = new Intl.DateTimeFormat(
    locale,
    timed
      ? { day: 'numeric', month: 'short', ...TIME, timeZone }
      : { weekday: 'short', day: 'numeric', month: 'short', year: 'numeric' },
  );
  const rangeLabel =
    subtitle ??
    (shown.length ? yearDay.formatRange(asDate(days[shown[0]]), asDate(days[shown.at(-1)])) : '');

  // Y-axis labels get their own gutter on the left, right-aligned, so they
  // never sit on top of the bars; the plot and the navigator start after it.
  const yTicks = [0, max / 2, max];
  const gutter = Math.ceil(Math.max(...yTicks.map(value => format(value).length)) * 7) + 12;
  const plotWidth = Math.max(width - gutter, 0);
  const slot = shown.length ? plotWidth / shown.length : 0;
  const ticks = Math.max(2, Math.min(7, Math.floor(plotWidth / 90)));
  const tickColumns = shown.length
    ? Array.from(
        new Set(
          Array.from({ length: ticks }, (_, i) =>
            Math.round((i * (shown.length - 1)) / (ticks - 1)),
          ),
        ),
      )
    : [];

  const onPlotMove = (event: PointerEvent<HTMLDivElement>) => {
    const rect = event.currentTarget.getBoundingClientRect();
    const x = event.clientX - rect.left - gutter;
    const column = Math.floor((x / plotWidth) * shown.length);
    setHover(column >= 0 && column < shown.length ? column : null);
  };

  const navSlot = plotWidth / Math.max(total, 1);
  const onNavDown = (event: PointerEvent<HTMLDivElement>) => {
    const x = event.clientX - event.currentTarget.getBoundingClientRect().left;
    const left = start * navSlot;
    const right = end * navSlot;
    let mode: 'left' | 'right' | 'move' = 'move';
    let from: [number, number] = [start, end];
    if (Math.abs(x - left) <= HANDLE + 8) mode = 'left';
    else if (Math.abs(x - right) <= HANDLE + 8) mode = 'right';
    else if (x < left || x > right) {
      // Click outside the window: center it there, then keep dragging.
      const size = end - start;
      const center = Math.round(x / navSlot);
      const next = Math.min(Math.max(center - Math.floor(size / 2), 0), total - size);
      from = [next, next + size];
      setRange(from);
    }
    drag.current = { mode, x, from };
    event.currentTarget.setPointerCapture(event.pointerId);
  };
  const onNavMove = (event: PointerEvent<HTMLDivElement>) => {
    if (!drag.current) return;
    const x = event.clientX - event.currentTarget.getBoundingClientRect().left;
    const shift = Math.round((x - drag.current.x) / navSlot);
    const [s, e] = drag.current.from;
    if (drag.current.mode === 'move') {
      const next = Math.min(Math.max(s + shift, 0), total - (e - s));
      setRange([next, next + (e - s)]);
    } else if (drag.current.mode === 'left') {
      setRange([Math.min(Math.max(s + shift, 0), e - MIN_DAYS), e]);
    } else {
      setRange([s, Math.max(Math.min(e + shift, total), s + MIN_DAYS)]);
    }
  };
  const onNavUp = () => {
    drag.current = null;
  };

  const toggle = (key: string) =>
    setHidden(current => {
      const next = new Set(current);
      if (next.has(key)) next.delete(key);
      else if (series.length - next.size > 1) next.add(key);
      return next;
    });

  const hoverDay = hover != null ? shown[hover] : null;
  const tooltipOnLeft = hover != null && hover >= shown.length / 2;

  return (
    <div className={plot.chart}>
      <div className={plot.head}>
        <div>
          <h2 className={plot.title}>{title}</h2>
          {rangeLabel && <div className={plot.range}>{rangeLabel}</div>}
        </div>
        {actions}
      </div>

      <div
        ref={plotRef}
        className={plot.plot}
        onPointerMove={onPlotMove}
        onPointerLeave={() => setHover(null)}
      >
        {width > 0 && (
          <svg
            className={plot.svg}
            width={width}
            height={PAD_TOP + PLOT_HEIGHT + AXIS_HEIGHT}
            role="img"
            aria-label={title}
          >
            {yTicks.map(value => (
              <text
                key={value}
                className={plot.axis}
                x={0}
                y={PAD_TOP + PLOT_HEIGHT - (value / max) * PLOT_HEIGHT}
                dominantBaseline="middle"
              >
                {format(value)}
              </text>
            ))}
            <g transform={`translate(${gutter}, ${PAD_TOP})`}>
              <Columns
                days={shown}
                series={visible}
                colors={visibleColors}
                width={plotWidth}
                height={PLOT_HEIGHT}
                max={max}
                dimmed={hover}
              />
              {/* Over the columns, which leave no gaps to see the lines through. */}
              {yTicks.map(value => {
                const y = PLOT_HEIGHT - (value / max) * PLOT_HEIGHT;
                return (
                  <line key={value} x1={0} x2={plotWidth} y1={y} y2={y} stroke="var(--grid-over)" />
                );
              })}
              {tickColumns.map((column, index) => (
                <text
                  key={column}
                  className={plot.axis}
                  x={(column + 0.5) * slot}
                  y={PLOT_HEIGHT + 22}
                  textAnchor={
                    index === 0 ? 'start' : index === tickColumns.length - 1 ? 'end' : 'middle'
                  }
                >
                  {tickLabel.format(asDate(days[shown[column]]))}
                </text>
              ))}
            </g>
          </svg>
        )}
        {hoverDay != null && (
          <div
            className={plot.tooltip}
            style={
              tooltipOnLeft
                ? { right: plotWidth - hover * slot + 8 }
                : { left: gutter + (hover + 1) * slot + 8 }
            }
          >
            <span className={plot.tooltipDay}>{fullDay.format(asDate(days[hoverDay]))}</span>
            {visible.map((item, index) => (
              <span key={item.key} className={plot.tooltipRow}>
                {visible.length > 1 && (
                  <span className={plot.swatch} style={{ background: visibleColors[index] }} />
                )}
                <span>{item.name}</span>
                <b>{format(item.values[hoverDay] ?? 0)}</b>
              </span>
            ))}
            {totalLabel && visible.length > 1 && (
              <span className={plot.tooltipRow}>
                <span className={plot.swatch} />
                <span>{totalLabel}</span>
                <b>{format(stackOf(hoverDay))}</b>
              </span>
            )}
          </div>
        )}
      </div>

      {hasNavigator && width > 0 && (
        <div
          className={styles.navigator}
          style={{ marginLeft: gutter }}
          onPointerDown={onNavDown}
          onPointerMove={onNavMove}
          onPointerUp={onNavUp}
          onPointerCancel={onNavUp}
        >
          <svg width={plotWidth} height={NAV_HEIGHT} aria-hidden>
            <Columns
              days={all}
              series={visible}
              colors={visibleColors}
              width={plotWidth}
              height={NAV_HEIGHT}
              max={navMax * 1.15}
            />
            {[
              [0, start * navSlot],
              [end * navSlot, plotWidth],
            ].map(([from, to], index) => (
              <rect
                key={index}
                className={styles.veil}
                x={from}
                width={Math.max(to - from, 0)}
                height={NAV_HEIGHT}
              />
            ))}
            {[start * navSlot + 2, end * navSlot - HANDLE - 2].map((x, index) => (
              <rect
                key={index}
                x={x}
                y={NAV_HEIGHT / 2 - 10}
                width={HANDLE}
                height={20}
                rx={2}
                fill="var(--zen-fg)"
              />
            ))}
          </svg>
        </div>
      )}

      {series.length > 1 && (
        <div className={styles.chips}>
          {series.map((item, index) => {
            const isOn = !hidden.has(item.key);
            const slotName = slotOf(item, index);
            return (
              <button
                key={item.key}
                type="button"
                className={styles.chip}
                aria-pressed={isOn}
                style={
                  isOn
                    ? { background: colors[index], color: `var(--stack-${slotName}-ink)` }
                    : undefined
                }
                onClick={() => toggle(item.key)}
              >
                <span className={styles.check} aria-hidden>
                  {isOn && '✓'}
                </span>
                <span className={styles.name}>{item.name}</span>
                <b>{format(sumOf(item))}</b>
                {isOn && shownTotal > 0 && (
                  <span>{`${Math.round((sumOf(item) / shownTotal) * 100)}%`}</span>
                )}
              </button>
            );
          })}
        </div>
      )}
    </div>
  );
}
