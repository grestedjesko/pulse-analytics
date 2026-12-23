import { useLocale, useNavigation, useTimezone } from '@/components/hooks';
import { DATE_RANGE_CONFIG, DEFAULT_DATE_RANGE_VALUE } from '@/lib/constants';
import { getOffsetDateRange, parseDateRange } from '@/lib/date';
import { getItem } from '@/lib/storage';

export const PERIODS = ['0day', '7day', '30day', '90day'] as const;

const FALLBACK = '30day';

// The period of the business pages and its bounds. Umami's default of 24 hours
// has no button here and means nothing for daily numbers, so it reads as 30 days.
export function usePeriod(fixed?: string) {
  const {
    query: { date, offset = 0 },
  } = useNavigation();
  const { locale } = useLocale();
  const { timezone, toUtc, canonicalizeTimezone } = useTimezone();

  const picked: string = date || getItem(DATE_RANGE_CONFIG);
  const value =
    fixed ?? (!picked || picked === DEFAULT_DATE_RANGE_VALUE ? FALLBACK : String(picked));
  const shift = fixed ? 0 : Number(offset);
  const parsed =
    parseDateRange(value, undefined, locale, timezone) ??
    parseDateRange(FALLBACK, undefined, locale, timezone);
  const { startDate, endDate } = shift ? getOffsetDateRange(parsed, shift) : parsed;

  return {
    value: shift ? '' : value,
    startAt: +toUtc(startDate),
    endAt: +toUtc(endDate),
    timezone: canonicalizeTimezone(timezone),
  };
}
