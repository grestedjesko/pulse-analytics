import { useApi } from '@/components/hooks/useApi';
import { useLocale } from '@/components/hooks/useLocale';
import { useModified } from '@/components/hooks/useModified';
import { experimentText } from '@/lib/experiments/messages';

export function useExperimentText() {
  const { locale } = useLocale();

  return experimentText(locale);
}

export function useFlagsQuery(websiteId: string) {
  const { get, useQuery } = useApi();
  const { modified } = useModified('flags');

  return useQuery({
    queryKey: ['website:flags', { websiteId, modified }],
    queryFn: () => get(`/websites/${websiteId}/flags`),
    enabled: !!websiteId,
  });
}

export function useExperimentsQuery(websiteId: string) {
  const { get, useQuery } = useApi();
  const { modified } = useModified('experiments');

  return useQuery({
    queryKey: ['website:experiments', { websiteId, modified }],
    queryFn: () => get(`/websites/${websiteId}/experiments`),
    enabled: !!websiteId,
  });
}

export function useExperimentQuery(websiteId: string, experimentId: string) {
  const { get, useQuery } = useApi();
  const { modified } = useModified('experiments');

  return useQuery({
    queryKey: ['website:experiment', { websiteId, experimentId, modified }],
    queryFn: () => get(`/websites/${websiteId}/experiments/${experimentId}`),
    enabled: !!websiteId && !!experimentId,
  });
}

export function useExperimentResultsQuery(
  websiteId: string,
  experimentId: string,
  refresh: number,
  dimension?: string,
) {
  const { get, useQuery } = useApi();
  const { modified } = useModified('experiments');

  return useQuery({
    queryKey: [
      'website:experiment:results',
      { websiteId, experimentId, modified, refresh, dimension },
    ],
    queryFn: () =>
      get(`/websites/${websiteId}/experiments/${experimentId}/results`, {
        ...(refresh && { refresh: 1 }),
        ...(dimension && { dimension }),
      }),
    enabled: !!websiteId && !!experimentId,
  });
}

export function useVariationRecordingsQuery(
  websiteId: string,
  experimentId: string,
  variation: string,
) {
  const { get, useQuery } = useApi();

  return useQuery({
    queryKey: ['website:experiment:recordings', { websiteId, experimentId, variation }],
    queryFn: () =>
      get(`/websites/${websiteId}/experiments/${experimentId}/recordings`, { variation }),
    enabled: !!websiteId && !!experimentId && !!variation,
  });
}

// Without `metric` the server takes the primary one.
export function useExperimentDailyQuery(
  websiteId: string,
  experimentId: string,
  timezone: string,
  metric?: string,
) {
  const { get, useQuery } = useApi();
  const { modified } = useModified('experiments');

  return useQuery({
    queryKey: ['website:experiment:daily', { websiteId, experimentId, timezone, metric, modified }],
    queryFn: () =>
      get(`/websites/${websiteId}/experiments/${experimentId}/daily`, {
        timezone,
        ...(metric && { metric }),
      }),
    enabled: !!websiteId && !!experimentId,
  });
}
