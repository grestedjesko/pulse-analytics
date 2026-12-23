// Flag and variation values are JSON. Text inputs accept JSON (true, 42,
// {"a":1}) and treat anything else as a plain string, so typing
// new-packages does not require quotes.

export function parseFlagValue(text: string): unknown {
  const trimmed = text.trim();

  try {
    return JSON.parse(trimmed);
  } catch {
    return trimmed;
  }
}

export function formatFlagValue(value: unknown): string {
  return typeof value === 'string' ? value : JSON.stringify(value);
}

type FunnelStep = { type: 'event' | 'path'; value: string };

// Funnel steps are edited as text, one per line: "/path" or an event name.
export function parseFunnelSteps(text: string): FunnelStep[] {
  return text
    .split('\n')
    .map(line => line.trim())
    .filter(Boolean)
    .map(value => ({ type: value.startsWith('/') ? 'path' : 'event', value }));
}

export function formatFunnelSteps(steps: FunnelStep[]): string {
  return steps.map(step => step.value).join('\n');
}

// Metric ids link stored results to metrics, so existing ids never change;
// new ones are derived from the name (or numbered) and made unique.
export function assignMetricIds<T extends { id?: string; name: string }>(
  metrics: T[],
): (T & { id: string })[] {
  const used = new Set(metrics.map(m => m.id).filter(Boolean));

  return metrics.map((metric, i) => {
    if (metric.id) return metric as T & { id: string };

    const slug = metric.name
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, '-')
      .replace(/^-+|-+$/g, '');
    const base = slug || `metric-${i + 1}`;
    let id = base;

    for (let n = 2; used.has(id); n++) {
      id = `${base}-${n}`;
    }

    used.add(id);

    return { ...metric, id };
  });
}

const TRANSLIT: Record<string, string> = {
  а: 'a',
  б: 'b',
  в: 'v',
  г: 'g',
  д: 'd',
  е: 'e',
  ё: 'e',
  ж: 'zh',
  з: 'z',
  и: 'i',
  й: 'y',
  к: 'k',
  л: 'l',
  м: 'm',
  н: 'n',
  о: 'o',
  п: 'p',
  р: 'r',
  с: 's',
  т: 't',
  у: 'u',
  ф: 'f',
  х: 'h',
  ц: 'ts',
  ч: 'ch',
  ш: 'sh',
  щ: 'sch',
  ъ: '',
  ы: 'y',
  ь: '',
  э: 'e',
  ю: 'yu',
  я: 'ya',
  ә: 'a',
  ғ: 'g',
  қ: 'q',
  ң: 'n',
  ө: 'o',
  ұ: 'u',
  ү: 'u',
  һ: 'h',
  і: 'i',
};

// A key suggestion from a name; the result satisfies keySchema, or is empty.
export function slugifyKey(name: string): string {
  return Array.from(name.toLowerCase(), char => TRANSLIT[char] ?? char)
    .join('')
    .replace(/[^a-z0-9_]+/g, '-')
    .replace(/^[-_]+/, '')
    .slice(0, 100)
    .replace(/[-_]+$/, '');
}

const roundShare = (value: number) => Math.round(value * 100) / 100;

// Wide enough for shares rounded to two decimals, e.g. 33.33 × 3.
const SHARE_TOLERANCE = 0.05;

export const weightTotal = (weights: number[]) =>
  roundShare(weights.reduce((sum, weight) => sum + (weight || 0), 0));

export const isFullSplit = (weights: number[]) =>
  weights.every(weight => weight > 0) && Math.abs(weightTotal(weights) - 100) <= SHARE_TOLERANCE;

export const evenShare = (count: number) => roundShare(100 / count);

// Weights are relative, so older experiments may not add up to 100.
export function toShares(weights: number[]): number[] {
  const total = weights.reduce((sum, weight) => sum + weight, 0);

  if (!total || isFullSplit(weights)) return weights;

  return weights.map(weight => roundShare((weight / total) * 100));
}
