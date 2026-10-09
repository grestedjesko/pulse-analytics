import { Column, Row, Text } from '@umami/react-zen';
import { type PointerEvent, useState } from 'react';
import styles from './PulseLineChart.module.css';

// Small SVG line chart for daily series (experiments, active people): one y
// axis, 2px lines, crosshair tooltip, marker on the last point. Colors are the
// validated categorical palette tokens from PulseLineChart.module.css.
const WIDTH = 560;
const HEIGHT = 200;
const PAD = { top: 12, right: 16, bottom: 24, left: 52 };

const seriesColor = (index: number) => `var(--series-${(index % 4) + 1})`;

const shortDay = (day: string) => `${day.slice(8, 10)}.${day.slice(5, 7)}`;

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
  const [hover, setHover] = useState<number | null>(null);
  const plotWidth = WIDTH - PAD.left - PAD.right;
  const plotHeight = HEIGHT - PAD.top - PAD.bottom;
  const max = niceMax(
    Math.max(0, ...series.flatMap(s => s.values.filter((v): v is number => v != null))),
  );
  const x = (i: number) => PAD.left + (days.length > 1 ? (i / (days.length - 1)) * plotWidth : 0);
  const y = (v: number) => PAD.top + plotHeight - (v / max) * plotHeight;
  const ticks = [0, max / 2, max];
  const labelDays = [...new Set([0, Math.floor((days.length - 1) / 2), days.length - 1])];

  // Gaps (null) split a line into segments.
  const path = (values: (number | null)[]) =>
    values
      .map((v, i) =>
        v == null ? '' : `${i === 0 || values[i - 1] == null ? 'M' : 'L'}${x(i)},${y(v)}`,
      )
      .join(' ');

  const onMove = (event: PointerEvent<SVGRectElement>) => {
    const box = event.currentTarget.ownerSVGElement.getBoundingClientRect();
    const svgX = ((event.clientX - box.left) / box.width) * WIDTH;
    const index = Math.round(((svgX - PAD.left) / plotWidth) * (days.length - 1));
    setHover(Math.min(days.length - 1, Math.max(0, index)));
  };

  const lastIndex = (values: (number | null)[]) => values.findLastIndex(v => v != null);

  return (
    <Column gap="2" className={styles.chart}>
      <Text weight="bold">{title}</Text>
      {legend && (
        <Row gap="4" wrap="wrap">
          {series.map((s, index) => (
            <Row key={s.key} alignItems="center" gap="2">
              <span className={styles.swatch} style={{ background: seriesColor(index) }} />
              <Text color="muted">{s.name}</Text>
            </Row>
          ))}
        </Row>
      )}
      <div className={styles.chartFrame}>
        <svg
          viewBox={`0 0 ${WIDTH} ${HEIGHT}`}
          width="100%"
          role="img"
          aria-label={title}
          className={styles.chartSvg}
        >
          {ticks.map(tick => (
            <g key={tick}>
              <line
                x1={PAD.left}
                x2={WIDTH - PAD.right}
                y1={y(tick)}
                y2={y(tick)}
                stroke="var(--grid)"
                strokeWidth={1}
              />
              <text x={PAD.left - 8} y={y(tick) + 4} textAnchor="end" className={styles.axis}>
                {format(tick)}
              </text>
            </g>
          ))}
          {labelDays.map(i => (
            <text
              key={i}
              x={x(i)}
              y={HEIGHT - 6}
              textAnchor={i === 0 ? 'start' : i === days.length - 1 ? 'end' : 'middle'}
              className={styles.axis}
            >
              {shortDay(days[i])}
            </text>
          ))}
          {hover != null && (
            <line
              x1={x(hover)}
              x2={x(hover)}
              y1={PAD.top}
              y2={PAD.top + plotHeight}
              stroke="var(--neutral)"
              strokeWidth={1}
            />
          )}
          {series.map((s, index) => (
            <path
              key={s.key}
              d={path(s.values)}
              fill="none"
              stroke={seriesColor(index)}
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
                  r={4}
                  fill={seriesColor(index)}
                  stroke="var(--surface)"
                  strokeWidth={2}
                />
              )
            );
          })}
          <rect
            x={PAD.left}
            y={PAD.top}
            width={plotWidth}
            height={plotHeight}
            fill="transparent"
            onPointerMove={onMove}
            onPointerLeave={() => setHover(null)}
          />
        </svg>
        {hover != null && (
          <div
            className={styles.tooltip}
            style={{
              left: `${(x(hover) / WIDTH) * 100}%`,
              transform: `translateX(${hover > (days.length - 1) / 2 ? 'calc(-100% - 12px)' : '12px'})`,
            }}
          >
            <Text weight="bold">{shortDay(days[hover])}</Text>
            {series.map((s, index) => (
              <Row key={s.key} alignItems="center" gap="2">
                <span className={styles.swatch} style={{ background: seriesColor(index) }} />
                <Text>{s.name}</Text>
                <Text weight="bold">
                  {s.values[hover] == null ? '—' : format(s.values[hover] as number)}
                </Text>
              </Row>
            ))}
          </div>
        )}
      </div>
    </Column>
  );
}
