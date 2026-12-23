import { type PointerEvent, useState } from 'react';
import { useElementWidth } from '@/components/hooks/useElementWidth';
import { useLocale } from '@/components/hooks/useLocale';
import plot from './Plot.module.css';

// Line chart for daily series (experiments, active people): one y axis, 2px
// lines, a crosshair with every value of the day, a marker on the last point.
const HEIGHT = 208;
const PAD = { top: 12, right: 8, bottom: 26 };

// A rounded top for the y axis whose half is also round (the middle tick):
// 1, 2, 4, 6, 8 or 10 times a power of ten.
function niceMax(value: number) {
  if (value <= 0) return 1;
  const power = 10 ** Math.floor(Math.log10(value));
  return [1, 2, 4, 6, 8, 10].map(step => step * power).find(step => step >= value) ?? value;
}

export interface LineSeries {
  key: string;
  name: string;
  values: (number | null)[];
  // A CSS color; by default the next one of the chart palette.
  color?: string;
}

export function PulseLineChart({
  title,
  days,
  series,
  format,
  legend = series.length > 1,
}: {
  title: string;
  days: string[];
  series: LineSeries[];
  format: (value: number) => string;
  // Shown for several series unless the page already has a shared legend.
  legend?: boolean;
}) {
  const { locale } = useLocale();
  const [ref, width] = useElementWidth();
  const [hover, setHover] = useState<number | null>(null);
  const max = niceMax(
    Math.max(0, ...series.flatMap(s => s.values.filter((v): v is number => v != null))),
  );
  const ticks = [0, max / 2, max];
  const left = Math.ceil(Math.max(...ticks.map(tick => format(tick).length)) * 7) + 12;
  const plotWidth = Math.max(width - left - PAD.right, 0);
  const x = (i: number) => left + (days.length > 1 ? (i / (days.length - 1)) * plotWidth : 0);
  const y = (v: number) => PAD.top + HEIGHT - (v / max) * HEIGHT;
  const labelDays = [...new Set([0, Math.floor((days.length - 1) / 2), days.length - 1])];
  const color = (index: number) => series[index].color ?? `var(--series-${(index % 5) + 1})`;
  const shortDay = new Intl.DateTimeFormat(locale, { day: 'numeric', month: 'short' });
  const dayOf = (index: number) => shortDay.format(new Date(`${days[index]}T00:00:00`));

  // Gaps (null) split a line into segments.
  const path = (values: (number | null)[]) =>
    values
      .map((v, i) =>
        v == null ? '' : `${i === 0 || values[i - 1] == null ? 'M' : 'L'}${x(i)},${y(v)}`,
      )
      .join(' ');

  const onMove = (event: PointerEvent<HTMLDivElement>) => {
    const box = event.currentTarget.getBoundingClientRect();
    const index = Math.round(((event.clientX - box.left - left) / plotWidth) * (days.length - 1));
    setHover(Math.min(days.length - 1, Math.max(0, index)));
  };

  const lastIndex = (values: (number | null)[]) => values.findLastIndex(v => v != null);

  return (
    <div className={plot.chart}>
      <div className={plot.head}>
        <h2 className={plot.title}>{title}</h2>
        {legend && (
          <div className={plot.legend}>
            {series.map((s, index) => (
              <span key={s.key} className={plot.legendItem}>
                <span className={plot.swatch} style={{ background: color(index) }} />
                {s.name}
              </span>
            ))}
          </div>
        )}
      </div>
      <div
        ref={ref}
        className={plot.plot}
        onPointerMove={onMove}
        onPointerLeave={() => setHover(null)}
      >
        {width > 0 && (
          <svg
            className={plot.svg}
            width={width}
            height={PAD.top + HEIGHT + PAD.bottom}
            role="img"
            aria-label={title}
          >
            {ticks.map(tick => (
              <g key={tick}>
                <line
                  x1={left}
                  x2={left + plotWidth}
                  y1={y(tick)}
                  y2={y(tick)}
                  stroke="var(--grid)"
                />
                <text x={0} y={y(tick)} dominantBaseline="middle" className={plot.axis}>
                  {format(tick)}
                </text>
              </g>
            ))}
            {labelDays.map(i => (
              <text
                key={i}
                x={x(i)}
                y={PAD.top + HEIGHT + 22}
                textAnchor={i === 0 ? 'start' : i === days.length - 1 ? 'end' : 'middle'}
                className={plot.axis}
              >
                {dayOf(i)}
              </text>
            ))}
            {hover != null && (
              <line
                x1={x(hover)}
                x2={x(hover)}
                y1={PAD.top}
                y2={PAD.top + HEIGHT}
                stroke="var(--zen-border-strong)"
              />
            )}
            {series.map((s, index) => (
              <path
                key={s.key}
                d={path(s.values)}
                fill="none"
                stroke={color(index)}
                strokeWidth={2}
                strokeLinejoin="round"
                strokeLinecap="round"
              />
            ))}
            {series.map((s, index) => {
              const i = hover ?? lastIndex(s.values);
              const v = s.values[i];
              return (
                v != null && (
                  <circle
                    key={s.key}
                    cx={x(i)}
                    cy={y(v)}
                    r={5}
                    fill={color(index)}
                    stroke="var(--block)"
                    strokeWidth={2}
                  />
                )
              );
            })}
          </svg>
        )}
        {hover != null && (
          <div
            className={plot.tooltip}
            style={
              hover > (days.length - 1) / 2
                ? { right: width - x(hover) + 12 }
                : { left: x(hover) + 12 }
            }
          >
            <span className={plot.tooltipDay}>{dayOf(hover)}</span>
            {series.map((s, index) => (
              <span key={s.key} className={plot.tooltipRow}>
                <span className={plot.swatch} style={{ background: color(index) }} />
                <span>{s.name}</span>
                <b>{s.values[hover] == null ? '—' : format(s.values[hover] as number)}</b>
              </span>
            ))}
          </div>
        )}
      </div>
    </div>
  );
}
