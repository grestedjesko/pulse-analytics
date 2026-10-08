import { beforeEach, expect, test, vi } from 'vitest';
import { parseRequest } from '@/lib/request';
import { canUpdateWebsite, canViewWebsite } from '@/permissions';
import { createFlag, getWebsiteFlagByKey, getWebsiteFlags } from '@/queries/prisma/experiment';
import { GET, POST } from './route';

vi.mock('@/lib/request', () => ({ parseRequest: vi.fn() }));

vi.mock('@/permissions', () => ({
  canUpdateWebsite: vi.fn(),
  canViewWebsite: vi.fn(),
}));

vi.mock('@/queries/prisma/experiment', () => ({
  createFlag: vi.fn(),
  getWebsiteFlagByKey: vi.fn(),
  getWebsiteFlags: vi.fn(),
}));

const parseRequestMock = vi.mocked(parseRequest);
const canUpdateWebsiteMock = vi.mocked(canUpdateWebsite);
const canViewWebsiteMock = vi.mocked(canViewWebsite);
const createFlagMock = vi.mocked(createFlag);
const getWebsiteFlagByKeyMock = vi.mocked(getWebsiteFlagByKey);
const getWebsiteFlagsMock = vi.mocked(getWebsiteFlags);

const params = Promise.resolve({ websiteId: 'website-1' });
const auth = { user: { id: 'user-1' } };
const body = { key: 'new-onboarding', defaultValue: false };

beforeEach(() => {
  vi.resetAllMocks();
});

test('GET lists the flags of a viewable website', async () => {
  parseRequestMock.mockResolvedValue({ auth, query: {}, error: undefined } as any);
  canViewWebsiteMock.mockResolvedValue(true);
  getWebsiteFlagsMock.mockResolvedValue([{ id: 'flag-1' }] as any);

  const response = await GET(new Request('http://localhost'), { params });

  expect(response.status).toBe(200);
  expect(await response.json()).toEqual({ data: [{ id: 'flag-1' }] });
  expect(getWebsiteFlagsMock).toHaveBeenCalledWith('website-1');
});

test('GET is unauthorized without view access', async () => {
  parseRequestMock.mockResolvedValue({ auth, query: {}, error: undefined } as any);
  canViewWebsiteMock.mockResolvedValue(false);

  const response = await GET(new Request('http://localhost'), { params });

  expect(response.status).toBe(401);
  expect(getWebsiteFlagsMock).not.toHaveBeenCalled();
});

test('POST creates an enabled flag owned by the website and the user', async () => {
  parseRequestMock.mockResolvedValue({ auth, body, error: undefined } as any);
  canUpdateWebsiteMock.mockResolvedValue(true);
  getWebsiteFlagByKeyMock.mockResolvedValue(null);
  createFlagMock.mockResolvedValue({ id: 'flag-1', ...body } as any);

  const response = await POST(new Request('http://localhost', { method: 'POST' }), { params });

  expect(response.status).toBe(200);
  expect(createFlagMock).toHaveBeenCalledWith({
    id: expect.any(String),
    websiteId: 'website-1',
    createdBy: 'user-1',
    key: 'new-onboarding',
    description: undefined,
    enabled: true,
    defaultValue: false,
    rollout: null,
  });
});

test('POST rejects a key the website already uses', async () => {
  parseRequestMock.mockResolvedValue({ auth, body, error: undefined } as any);
  canUpdateWebsiteMock.mockResolvedValue(true);
  getWebsiteFlagByKeyMock.mockResolvedValue({ id: 'existing' } as any);

  const response = await POST(new Request('http://localhost', { method: 'POST' }), { params });

  expect(response.status).toBe(400);
  expect(createFlagMock).not.toHaveBeenCalled();
});

test('POST is unauthorized without update access', async () => {
  parseRequestMock.mockResolvedValue({ auth, body, error: undefined } as any);
  canUpdateWebsiteMock.mockResolvedValue(false);

  const response = await POST(new Request('http://localhost', { method: 'POST' }), { params });

  expect(response.status).toBe(401);
  expect(createFlagMock).not.toHaveBeenCalled();
});

test('POST returns the validation error', async () => {
  const error = () => new Response('bad', { status: 400 });
  parseRequestMock.mockResolvedValue({ auth: null, body: null, error } as any);

  const response = await POST(new Request('http://localhost', { method: 'POST' }), { params });

  expect(response.status).toBe(400);
});
