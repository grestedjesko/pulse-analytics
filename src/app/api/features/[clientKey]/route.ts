import { z } from 'zod';
import { corsPreflight, withCorsHeaders } from '@/lib/cors';
import { buildFeaturePayload, toFlagDefinitions } from '@/lib/experiments/features';
import { fetchWebsite } from '@/lib/load';
import { json, notFound } from '@/lib/response';
import { getWebsiteFlags } from '@/queries/prisma/experiment';

// Read by the GrowthBook SDKs (miniapp and backend). Public like /api/send:
// the client key is the website id, which the tracker already exposes.
const CACHE_HEADERS = { 'Cache-Control': 'public, max-age=30' };

export function OPTIONS() {
  return corsPreflight();
}

export async function GET(
  _request: Request,
  { params }: { params: Promise<{ clientKey: string }> },
) {
  const { clientKey } = await params;

  if (!z.uuid().safeParse(clientKey).success) {
    return withCorsHeaders(notFound());
  }

  const website = await fetchWebsite(clientKey);

  if (!website) {
    return withCorsHeaders(notFound());
  }

  const flags = await getWebsiteFlags(website.id);
  const payload = buildFeaturePayload(toFlagDefinitions(flags as any));

  return withCorsHeaders(json(payload), CACHE_HEADERS);
}
