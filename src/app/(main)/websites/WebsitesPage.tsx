'use client';
import { Column, Loading } from '@umami/react-zen';
import { useEffect } from 'react';
import { PageBody } from '@/components/common/PageBody';
import { PageHeader } from '@/components/common/PageHeader';
import { Panel } from '@/components/common/Panel';
import { useLoginQuery, useMessages, useNavigation, useTeamMembersQuery } from '@/components/hooks';
import { ROLES } from '@/lib/constants';
import { useAccessibleWebsites } from './useAccessibleWebsites';
import { WebsiteAddButton } from './WebsiteAddButton';
import { WebsitesDataTable } from './WebsitesDataTable';

export function WebsitesPage() {
  const { user } = useLoginQuery();
  const { teamId, query, router } = useNavigation();
  const { t, labels } = useMessages();
  const { data } = useTeamMembersQuery(teamId);
  const { onlyWebsiteId, isLoading } = useAccessibleWebsites();
  // ?all=1 keeps the list reachable, e.g. to add a second project
  const showList = query.all !== undefined;
  const redirectId = showList ? undefined : onlyWebsiteId;

  useEffect(() => {
    if (redirectId) {
      router.replace(`/websites/${redirectId}`);
    }
  }, [redirectId, router]);

  const showActions =
    (teamId &&
      data?.data.filter(team => team.userId === user.id && team.role !== ROLES.teamViewOnly)
        .length > 0) ||
    (!teamId && user.role !== ROLES.viewOnly);

  // hold the list back until we know there is no single project to jump to
  if (redirectId || (!showList && isLoading)) {
    return <Loading placement="absolute" />;
  }

  return (
    <PageBody>
      <Column gap="2">
        <PageHeader title={t(labels.websites)}>
          {showActions && <WebsiteAddButton teamId={teamId} />}
        </PageHeader>
        <Panel>
          <WebsitesDataTable teamId={teamId} showActions={showActions} />
        </Panel>
      </Column>
    </PageBody>
  );
}
