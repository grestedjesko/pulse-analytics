import type { Metadata } from 'next';
import { ActiveUsersPage } from './ActiveUsersPage';

export default async function ({ params }: { params: Promise<{ websiteId: string }> }) {
  const { websiteId } = await params;

  return <ActiveUsersPage websiteId={websiteId} />;
}

export const metadata: Metadata = {
  title: 'Active users',
};
