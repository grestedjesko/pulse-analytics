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
