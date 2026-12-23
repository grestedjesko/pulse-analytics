import { useLoginQuery, useUserWebsitesQuery } from '@/components/hooks';

// The shell only needs to tell "one website" from "several", team-owned ones included.
export function useAccessibleWebsites() {
  const { user } = useLoginQuery();
  const { data, isLoading } = useUserWebsitesQuery(
    { userId: user?.id },
    // page and search override the ones usePagedQuery takes from the current URL
    { includeTeams: true, pageSize: 2, page: 1, search: '' },
    { enabled: !!user },
  );
  const count: number | undefined = data?.count;

  return { count, isLoading, onlyWebsiteId: count === 1 ? data.data[0]?.id : undefined };
}
