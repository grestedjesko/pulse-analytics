import { describe, expect, test } from 'vitest';
import { experimentText, TEXT } from './messages';

describe('experimentText', () => {
  test('uses Russian for ru locales', () => {
    expect(experimentText('ru-RU').experiments).toBe('Эксперименты');
  });

  test.each(['en-US', 'de-DE', '', undefined])('falls back to English for %j', locale => {
    expect(experimentText(locale as string).experiments).toBe('Experiments');
  });

  test('every language has the same keys', () => {
    expect(Object.keys(TEXT.ru).sort()).toEqual(Object.keys(TEXT.en).sort());
  });

  test('no translation is empty', () => {
    for (const [language, text] of Object.entries(TEXT)) {
      for (const [key, value] of Object.entries(text)) {
        expect(value, `${language}.${key}`).not.toBe('');
      }
    }
  });
});
