import { NavMenu } from '@/components/common/NavMenu';
import { useMessages, useNavigation, useWebsiteNavItems } from '@/components/hooks';
import { useAccessibleWebsites } from '../useAccessibleWebsites';

export function WebsiteNav({
  websiteId,
  onItemClick,
}: {
  websiteId: string;
  onItemClick?: () => void;
}) {
  const { t, labels } = useMessages();
  const { renderUrl } = useNavigation();
  const { items, selectedKey } = useWebsiteNavItems(websiteId);
  const { count, isLoading } = useAccessibleWebsites();
  // with a single website there is no list to go back to: /websites leads here again
  const showBack = !isLoading && count !== 1;

  return (
    <NavMenu
      items={items}
      selectedKey={selectedKey}
      back={
        showBack ? { label: t(labels.websites), path: renderUrl('/websites', false) } : undefined
      }
      onItemClick={onItemClick}
    />
  );
}
