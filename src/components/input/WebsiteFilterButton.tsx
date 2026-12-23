import { useFilters, useMessages, useNavigation } from '@/components/hooks';
import { ListFilter } from '@/components/icons';
import { DialogButton } from '@/components/input/DialogButton';
import { FilterEditForm } from '@/components/input/FilterEditForm';
import {
  filtersArrayToObject,
  serializeSessionPropertyFilters,
  serializeUniversalEventPropertyFilters,
} from '@/lib/params';

export function WebsiteFilterButton({
  websiteId,
}: {
  websiteId?: string;
  position?: 'bottom' | 'top' | 'left' | 'right';
  alignment?: 'end' | 'center' | 'start';
}) {
  const { t, labels } = useMessages();
  const { updateParams, pathname, router, query } = useNavigation();
  const { filters: currentFilters } = useFilters();
  const isEventsPath = pathname.endsWith('/events');

  const handleChange = ({
    filters,
    eventPropertyFilters = [],
    sessionPropertyFilters = [],
    segment,
    cohort,
    match,
  }: any) => {
    const params = filtersArrayToObject(filters);
    const cleared = Object.fromEntries(currentFilters.map(f => [f.name, undefined]));
    const clearedEventPropertyFilters = Object.fromEntries(
      Object.keys(query)
        .filter(key => /^epf\d+$/.test(key))
        .map(key => [key, undefined]),
    );
    const clearedSessionPropertyFilters = Object.fromEntries(
      Object.keys(query)
        .filter(key => /^spf\d+$/.test(key))
        .map(key => [key, undefined]),
    );
    const eventPropertyParams = isEventsPath
      ? serializeUniversalEventPropertyFilters(eventPropertyFilters)
      : {};
    const sessionPropertyParams = serializeSessionPropertyFilters(sessionPropertyFilters);

    const url = updateParams({
      ...cleared,
      ...clearedEventPropertyFilters,
      ...clearedSessionPropertyFilters,
      ...params,
      ...eventPropertyParams,
      ...sessionPropertyParams,
      segment,
      cohort,
      match,
      // Bounce filtering has no toggle any more; drop it from old links.
      excludeBounce: undefined,
    });

    router.push(url);
  };

  return (
    <DialogButton
      icon={<ListFilter />}
      label={t(labels.filter)}
      variant="outline"
      height="min(80dvh, calc(100dvh - 40px))"
    >
      {({ close }) => (
        <FilterEditForm websiteId={websiteId} onChange={handleChange} onClose={close} />
      )}
    </DialogButton>
  );
}
