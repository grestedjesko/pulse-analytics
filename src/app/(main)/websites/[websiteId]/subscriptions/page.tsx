import type { Metadata } from 'next';
import { PikmePage } from '../pikme/PikmePage';

export default async function ({ params }: { params: Promise<{ websiteId: string }> }) {
  const { websiteId } = await params;

  return <PikmePage websiteId={websiteId} view="subscriptions" />;
}

export const metadata: Metadata = {
  title: 'Subscriptions',
};
