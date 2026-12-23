// Inputs that suggest values from real data but keep any typed text, so a metric
// can be set up before its event is tracked. LookupField is not used: its
// combobox drops text that was not picked from the list when the focus leaves.
import { Autocomplete, type AutocompleteProps, useDebounce } from '@umami/react-zen';
import { endOfDay, subMonths } from 'date-fns';
import { useState } from 'react';
import { useApi, useWebsiteValuesQuery } from '@/components/hooks';
import { DATA_TYPE } from '@/lib/constants';

type SuggestProps = Omit<AutocompleteProps, 'items' | 'value'> & {
  websiteId: string;
  value?: string;
};

function useLastHalfYear() {
  const [range] = useState(() => {
    const endDate = endOfDay(new Date());
    return { startDate: subMonths(endDate, 6), endDate };
  });

  return range;
}

export function ValueSuggestField({
  websiteId,
  type,
  value = '',
  ...props
}: SuggestProps & { type: 'event' | 'path' }) {
  const search = useDebounce(value, 300);
  const { data } = useWebsiteValuesQuery({ websiteId, type, search, ...useLastHalfYear() });
  const items: string[] = (data ?? []).map((item: { value: string }) => item.value);

  return <Autocomplete {...props} value={value} items={items} />;
}

export function PropertySuggestField({
  websiteId,
  eventName,
  value = '',
  ...props
}: SuggestProps & { eventName: string }) {
  const { get, useQuery } = useApi();
  const { startDate, endDate } = useLastHalfYear();
  const { data } = useQuery<any>({
    queryKey: ['website:experiment:properties', { websiteId, eventName, startDate, endDate }],
    queryFn: () =>
      get(`/websites/${websiteId}/event-data/fields`, {
        startAt: +startDate,
        endAt: +endDate,
        ...(eventName && { eventName }),
      }),
    enabled: !!websiteId,
  });
  const items: string[] = (Array.isArray(data) ? data : [])
    .filter(field => field.dataType === DATA_TYPE.number)
    .map(field => field.propertyName);

  return <Autocomplete {...props} value={value} items={[...new Set(items)]} />;
}
