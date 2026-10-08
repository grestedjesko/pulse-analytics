import { describe, expect, test } from 'vitest';
import { formatFlagValue, parseFlagValue } from './values';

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
