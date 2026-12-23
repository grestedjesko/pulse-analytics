import { describe, expect, test, vi } from 'vitest';

vi.mock('@/lib/prisma', () => ({ default: {} }));

const { stack, OTHER_KEY } = await import('./getBusinessReport');

const days = ['2026-10-01', '2026-10-02'];
const row = (day: string, key: string | null, count: number) => ({ day, key, count });

describe('stack', () => {
  test('six keys or fewer keep their own series, biggest first', () => {
    const rows = ['a', 'b', 'c', 'd', 'e', null].map((key, i) => row(days[0], key, i + 1));
    expect(stack(days, rows).map(series => series.key)).toEqual([null, 'e', 'd', 'c', 'b', 'a']);
  });

  test('past six keys the top five stay and the rest fold into other', () => {
    const rows = [
      ...['a', 'b', 'c', 'd', 'e'].map(key => row(days[0], key, 10)),
      row(days[0], 'f', 2),
      row(days[1], 'g', 3),
    ];
    const series = stack(days, rows);
    expect(series.map(item => item.key)).toEqual(['a', 'b', 'c', 'd', 'e', OTHER_KEY]);
    expect(series.at(-1).values).toEqual([2, 3]);
  });
});
