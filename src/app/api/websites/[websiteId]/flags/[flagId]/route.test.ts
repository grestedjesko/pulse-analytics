import { beforeEach, expect, test, vi } from 'vitest';
import { parseRequest } from '@/lib/request';
import { canUpdateWebsite, canViewWebsite } from '@/permissions';
import { deleteFlag, getWebsiteFlag, updateFlag } from '@/queries/prisma/experiment';
import { DELETE, GET, POST } from './route';

vi.mock('@/lib/request', () => ({ parseRequest: vi.fn() }));

vi.mock('@/permissions', () => ({
  canUpdateWebsite: vi.fn(),
  canViewWebsite: vi.fn(),
}));

vi.mock('@/queries/prisma/experiment', () => ({
  deleteFlag: vi.fn(),
  getWebsiteFlag: vi.fn(),
  updateFlag: vi.fn(),
}));

const parseRequestMock = vi.mocked(parseRequest);
const canUpdateWebsiteMock = vi.mocked(canUpdateWebsite);
const canViewWebsiteMock = vi.mocked(canViewWebsite);
const deleteFlagMock = vi.mocked(deleteFlag);
const getWebsiteFlagMock = vi.mocked(getWebsiteFlag);
const updateFlagMock = vi.mocked(updateFlag);

const params = Promise.resolve({ websiteId: 'website-1', flagId: 'flag-1' });
const auth = { user: { id: 'user-1' } };
const flag = { id: 'flag-1', key: 'new-onboarding', experiments: [] };
const request = () => new Request('http://localhost');

beforeEach(() => {
  vi.resetAllMocks();
});

test('GET returns the flag with its experiments', async () => {
  parseRequestMock.mockResolvedValue({ auth, error: undefined } as any);
  canViewWebsiteMock.mockResolvedValue(true);
  getWebsiteFlagMock.mockResolvedValue(flag as any);

  const response = await GET(request(), { params });

  expect(response.status).toBe(200);
  expect(await response.json()).toEqual(flag);
  expect(getWebsiteFlagMock).toHaveBeenCalledWith('website-1', 'flag-1');
});

test('GET returns 404 for a flag of another website', async () => {
  parseRequestMock.mockResolvedValue({ auth, error: undefined } as any);
  canViewWebsiteMock.mockResolvedValue(true);
  getWebsiteFlagMock.mockResolvedValue(null);

  expect((await GET(request(), { params })).status).toBe(404);
});

test('POST updates the flag settings', async () => {
  const body = { key: 'new-onboarding', enabled: false, defaultValue: true, rollout: null };
  parseRequestMock.mockResolvedValue({ auth, body, error: undefined } as any);
  canUpdateWebsiteMock.mockResolvedValue(true);
  getWebsiteFlagMock.mockResolvedValue(flag as any);
  updateFlagMock.mockResolvedValue({ ...flag, ...body } as any);

  const response = await POST(request(), { params });

  expect(response.status).toBe(200);
  expect(updateFlagMock).toHaveBeenCalledWith('flag-1', {
    description: undefined,
    enabled: false,
    defaultValue: true,
    rollout: null,
  });
});

test('POST refuses to change the key that clients read', async () => {
  parseRequestMock.mockResolvedValue({
    auth,
    body: { key: 'renamed', defaultValue: true },
    error: undefined,
  } as any);
  canUpdateWebsiteMock.mockResolvedValue(true);
  getWebsiteFlagMock.mockResolvedValue(flag as any);

  const response = await POST(request(), { params });

  expect(response.status).toBe(400);
  expect(updateFlagMock).not.toHaveBeenCalled();
});

test('POST is unauthorized without update access', async () => {
  parseRequestMock.mockResolvedValue({ auth, body: flag, error: undefined } as any);
  canUpdateWebsiteMock.mockResolvedValue(false);

  expect((await POST(request(), { params })).status).toBe(401);
  expect(updateFlagMock).not.toHaveBeenCalled();
});

test('DELETE removes a flag without experiments', async () => {
  parseRequestMock.mockResolvedValue({ auth, error: undefined } as any);
  canUpdateWebsiteMock.mockResolvedValue(true);
  getWebsiteFlagMock.mockResolvedValue(flag as any);

  const response = await DELETE(request(), { params });

  expect(response.status).toBe(200);
  expect(deleteFlagMock).toHaveBeenCalledWith('flag-1');
});

test('DELETE refuses a flag that has experiments', async () => {
  parseRequestMock.mockResolvedValue({ auth, error: undefined } as any);
  canUpdateWebsiteMock.mockResolvedValue(true);
  getWebsiteFlagMock.mockResolvedValue({ ...flag, experiments: [{ id: 'exp-1' }] } as any);

  const response = await DELETE(request(), { params });

  expect(response.status).toBe(400);
  expect(deleteFlagMock).not.toHaveBeenCalled();
});

test('DELETE is unauthorized without update access', async () => {
  parseRequestMock.mockResolvedValue({ auth, error: undefined } as any);
  canUpdateWebsiteMock.mockResolvedValue(false);

  expect((await DELETE(request(), { params })).status).toBe(401);
  expect(deleteFlagMock).not.toHaveBeenCalled();
});
