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
