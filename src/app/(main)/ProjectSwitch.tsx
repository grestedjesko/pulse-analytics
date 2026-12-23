'use client';
import { useNavigation, useWebsiteQuery } from '@/components/hooks';
import { WebsiteSelect } from '@/components/input/WebsiteSelect';
import styles from './Shell.module.css';
import { useAccessibleWebsites } from './websites/useAccessibleWebsites';

// The top of the menu: the open project, as a list to pick from when there are
// several.
export function ProjectSwitch() {
  const { websiteId, teamId, router, renderUrl } = useNavigation();
  const { count } = useAccessibleWebsites();
  const { data: website } = useWebsiteQuery(websiteId);

  const handleWebsiteChange = (value: string | number | null) => {
    if (value === null || value === undefined || value === '') {
      return;
    }

    router.push(renderUrl(`/websites/${value}`, false));
  };

  if (websiteId && count > 1) {
    return (
      <WebsiteSelect
        websiteId={websiteId}
        teamId={teamId}
        includeTeams
        onChange={handleWebsiteChange}
      />
    );
  }

  return <div className={styles.brand}>{(websiteId && website?.name) || 'Pulse'}</div>;
}
