import type { Metadata } from 'next';
import { BusinessPage } from './BusinessPage';

export default async function ({ params }: { params: Promise<{ websiteId: string }> }) {
  const { websiteId } = await params;

  return <BusinessPage websiteId={websiteId} />;
}

export const metadata: Metadata = {
  title: 'Business',
};
