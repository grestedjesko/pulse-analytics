import { beforeEach, expect, test, vi } from 'vitest';
import { fetchWebsite } from '@/lib/load';
import { getWebsiteFlags } from '@/queries/prisma/experiment';
import { GET, OPTIONS } from './route';

vi.mock('@/lib/load', () => ({
  fetchWebsite: vi.fn(),
}));

vi.mock('@/queries/prisma/experiment', () => ({
  getWebsiteFlags: vi.fn(),
}));

const fetchWebsiteMock = vi.mocked(fetchWebsite);
const getWebsiteFlagsMock = vi.mocked(getWebsiteFlags);

const WEBSITE_ID = 'f86bffe1-e8fb-4da7-b953-9269f2ba8709';

const request = () => new Request(`http://localhost/api/features/${WEBSITE_ID}`);
const params = (clientKey = WEBSITE_ID) => ({ params: Promise.resolve({ clientKey }) });

beforeEach(() => {
  fetchWebsiteMock.mockReset();
  getWebsiteFlagsMock.mockReset();
});

test('serves the flags of the website as a GrowthBook payload', async () => {
  fetchWebsiteMock.mockResolvedValue({ id: WEBSITE_ID } as any);
  getWebsiteFlagsMock.mockResolvedValue([
    {
      key: 'kill-switch',
      enabled: true,
      defaultValue: true,
      rollout: null,
      experiments: [],
    },
  ] as any);

  const response = await GET(request(), params());
  const body = await response.json();

  expect(response.status).toBe(200);
  expect(getWebsiteFlagsMock).toHaveBeenCalledWith(WEBSITE_ID);
  expect(body.features['kill-switch']).toEqual({ defaultValue: true, rules: [] });
  expect(body.dateUpdated).toEqual(expect.any(String));
});

test('allows any origin, like the tracker endpoints', async () => {
  fetchWebsiteMock.mockResolvedValue({ id: WEBSITE_ID } as any);
  getWebsiteFlagsMock.mockResolvedValue([]);

  const response = await GET(request(), params());

  expect(response.headers.get('Access-Control-Allow-Origin')).toBe('*');
  expect(response.headers.get('Cache-Control')).toBe('public, max-age=30');
});

test('answers the CORS preflight', () => {
  const response = OPTIONS();

  expect(response.status).toBe(204);
  expect(response.headers.get('Access-Control-Allow-Origin')).toBe('*');
});

test('returns 404 for an unknown website', async () => {
  fetchWebsiteMock.mockResolvedValue(null);

  const response = await GET(request(), params());

  expect(response.status).toBe(404);
  expect(getWebsiteFlagsMock).not.toHaveBeenCalled();
});

test('returns 404 for a client key that is not a website id', async () => {
  const response = await GET(request(), params('not-a-uuid'));

  expect(response.status).toBe(404);
  expect(fetchWebsiteMock).not.toHaveBeenCalled();
});
