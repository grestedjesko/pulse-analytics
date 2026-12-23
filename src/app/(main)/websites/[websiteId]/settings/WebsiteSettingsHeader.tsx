import { PageTitle } from '@/components/common/PageTitle';
import { useMessages, useWebsite } from '@/components/hooks';
import { decodePunycodeDomain } from '@/lib/format';

export function WebsiteSettingsHeader() {
  const website = useWebsite();
  const { t, labels } = useMessages();

  return (
    <PageTitle
      title={t(labels.settings)}
      description={[website?.name, decodePunycodeDomain(website?.domain)]
        .filter(Boolean)
        .join(', ')}
    />
  );
}
