import { beforeEach, expect, test, vi } from 'vitest';
import { getQueryFilters, parseRequest } from '@/lib/request';
import { canViewWebsite } from '@/permissions';
import { getActiveUsers } from '@/queries/sql/people/getActiveUsers';
import { GET } from './route';

vi.mock('@/lib/request', () => ({ parseRequest: vi.fn(), getQueryFilters: vi.fn() }));
vi.mock('@/permissions', () => ({ canViewWebsite: vi.fn() }));
vi.mock('@/queries/sql/people/getActiveUsers', () => ({ getActiveUsers: vi.fn() }));

const parseRequestMock = vi.mocked(parseRequest);
const filtersMock = vi.mocked(getQueryFilters);
const canViewWebsiteMock = vi.mocked(canViewWebsite);
const activeMock = vi.mocked(getActiveUsers);

const params = Promise.resolve({ websiteId: 'website-1' });
const request = () => new Request('http://localhost');

const startDate = new Date('2026-10-01T00:00:00Z');
const endDate = new Date('2026-10-08T23:59:59Z');
const rows = [{ day: '2026-10-01', dau: 1, wau: 1, mau: 1 }];

beforeEach(() => {
  vi.resetAllMocks();
  parseRequestMock.mockResolvedValue({ auth: {}, query: {}, error: undefined } as any);
  filtersMock.mockResolvedValue({ startDate, endDate, timezone: 'Europe/Moscow' } as any);
  canViewWebsiteMock.mockResolvedValue(true);
  activeMock.mockResolvedValue(rows);
});

test('returns active people per day of the selected range', async () => {
  const response = await GET(request(), { params });

  expect(response.status).toBe(200);
  expect(await response.json()).toEqual(rows);
  expect(activeMock).toHaveBeenCalledWith('website-1', startDate, endDate, 'Europe/Moscow');
});

test('days are in UTC when no time zone is given', async () => {
  filtersMock.mockResolvedValue({ startDate, endDate } as any);

  await GET(request(), { params });

  expect(activeMock.mock.calls[0][3]).toBe('UTC');
});

test('needs view access', async () => {
  canViewWebsiteMock.mockResolvedValue(false);

  expect((await GET(request(), { params })).status).toBe(401);
  expect(activeMock).not.toHaveBeenCalled();
});
