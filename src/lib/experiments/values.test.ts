import { describe, expect, test } from 'vitest';
import {
  assignMetricIds,
  evenShare,
  formatFlagValue,
  formatFunnelSteps,
  isFullSplit,
  parseFlagValue,
  parseFunnelSteps,
  slugifyKey,
  toShares,
  weightTotal,
} from './values';

describe('parseFlagValue', () => {
  test.each([
    ['true', true],
    ['false', false],
    ['42', 42],
    ['{"layout":"minimal"}', { layout: 'minimal' }],
    ['["a","b"]', ['a', 'b']],
    ['"quoted"', 'quoted'],
  ])('reads %s as JSON', (text, value) => {
    expect(parseFlagValue(text)).toEqual(value);
  });

  test.each([
    ['new-packages', 'new-packages'],
    ['  padded ', 'padded'],
    ['{broken', '{broken'],
  ])('keeps %j as a plain string', (text, value) => {
    expect(parseFlagValue(text)).toBe(value);
  });
});

describe('formatFlagValue', () => {
  test.each([
    [true, 'true'],
    [42, '42'],
    [{ layout: 'minimal' }, '{"layout":"minimal"}'],
    ['new-packages', 'new-packages'],
  ])('shows %j as %s', (value, text) => {
    expect(formatFlagValue(value)).toBe(text);
  });

  test('round-trips through parseFlagValue', () => {
    for (const value of [true, 0, 'x', { a: [1, 2] }]) {
      expect(parseFlagValue(formatFlagValue(value))).toEqual(value);
    }
  });
});

describe('funnel steps as text', () => {
  test('one step per line: paths start with a slash, anything else is an event', () => {
    expect(parseFunnelSteps('purchase_modal_opened\n/topup\n\n  payment_completed  ')).toEqual([
      { type: 'event', value: 'purchase_modal_opened' },
      { type: 'path', value: '/topup' },
      { type: 'event', value: 'payment_completed' },
    ]);
  });

  test('formats steps back to the same text', () => {
    const steps = [
      { type: 'event' as const, value: 'a' },
      { type: 'path' as const, value: '/b' },
    ];

    expect(parseFunnelSteps(formatFunnelSteps(steps))).toEqual(steps);
  });
});

describe('assignMetricIds', () => {
  test('derives a key-safe id from the name', () => {
    expect(assignMetricIds([{ name: 'Paid top-up' }, { name: 'Выручка' }])).toEqual([
      { name: 'Paid top-up', id: 'paid-top-up' },
      { name: 'Выручка', id: 'metric-2' },
    ]);
  });

  test('keeps existing ids so stored results still match', () => {
    expect(assignMetricIds([{ id: 'paid', name: 'Renamed' }])).toEqual([
      { id: 'paid', name: 'Renamed' },
    ]);
  });

  test('makes ids unique', () => {
    const ids = assignMetricIds([
      { name: 'Paid' },
      { name: 'Paid' },
      { id: 'paid-2', name: 'x' },
    ]).map(m => m.id);

    expect(new Set(ids).size).toBe(3);
  });
});

describe('slugifyKey', () => {
  test.each([
    ['Paid top-up', 'paid-top-up'],
    ['Новые пакеты №2', 'novye-pakety-2'],
    ['  _Щётка!  ', 'schetka'],
    ['!!!', ''],
  ])('turns %j into %j', (name, key) => {
    expect(slugifyKey(name)).toBe(key);
  });

  test('stays within the key length limit', () => {
    expect(slugifyKey(`${'a'.repeat(99)} b`)).toBe('a'.repeat(99));
  });
});

describe('traffic shares', () => {
  test('an even split of three counts as 100%', () => {
    const share = evenShare(3);

    expect(share).toBe(33.33);
    expect(weightTotal([share, share, share])).toBe(99.99);
    expect(isFullSplit([share, share, share])).toBe(true);
  });

  test('rejects a wrong total and empty shares', () => {
    expect(isFullSplit([50, 40])).toBe(false);
    expect(isFullSplit([100, 0])).toBe(false);
  });

  test('converts relative weights and leaves full splits alone', () => {
    expect(toShares([1, 3])).toEqual([25, 75]);
    expect(toShares([70, 30])).toEqual([70, 30]);
  });
});
