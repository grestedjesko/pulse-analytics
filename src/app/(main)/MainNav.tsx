import { NavMenu } from '@/components/common/NavMenu';
import { useMessages, useNavigation } from '@/components/hooks';
import { AdminNav } from './admin/AdminNav';
import { SettingsNav } from './settings/SettingsNav';
import { WebsiteNav } from './websites/[websiteId]/WebsiteNav';

// The menu for the current part of the app, shared by the sidebar and the
// phone sheet.
export function MainNav({ onItemClick }: { onItemClick?: () => void }) {
  const { t, labels } = useMessages();
  const { pathname, websiteId, renderUrl } = useNavigation();

  if (websiteId) {
    return <WebsiteNav websiteId={websiteId} onItemClick={onItemClick} />;
  }

  if (pathname.includes('/settings')) {
    return <SettingsNav onItemClick={onItemClick} />;
  }

  if (pathname.includes('/admin')) {
    return <AdminNav onItemClick={onItemClick} />;
  }

  return (
    <NavMenu
      items={[
        {
          items: [
            {
              id: 'websites',
              label: t(labels.websites),
              path: renderUrl('/websites?all=1', false),
            },
          ],
        },
      ]}
      selectedKey={pathname.startsWith(renderUrl('/websites', false)) ? 'websites' : undefined}
      onItemClick={onItemClick}
    />
  );
}
