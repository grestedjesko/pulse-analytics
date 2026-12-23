import { beforeEach, expect, test, vi } from 'vitest';
import { getQueryFilters, parseRequest } from '@/lib/request';
import { canViewWebsite } from '@/permissions';
import { getBusinessReport, isBusinessConnected } from '@/queries/sql/business/getBusinessReport';
import { GET } from './route';

vi.mock('@/lib/request', () => ({ parseRequest: vi.fn(), getQueryFilters: vi.fn() }));
vi.mock('@/permissions', () => ({ canViewWebsite: vi.fn() }));
vi.mock('@/queries/sql/business/getBusinessReport', () => ({
  getBusinessReport: vi.fn(),
  isBusinessConnected: vi.fn(),
}));

const parseRequestMock = vi.mocked(parseRequest);
const filtersMock = vi.mocked(getQueryFilters);
const canViewWebsiteMock = vi.mocked(canViewWebsite);
const reportMock = vi.mocked(getBusinessReport);
const connectedMock = vi.mocked(isBusinessConnected);

const params = Promise.resolve({ websiteId: 'website-1' });
const request = () => new Request('http://localhost');

let day = 0;
const report = { starsRate: 1.3, totals: { revenue: 100 } } as any;

beforeEach(() => {
  vi.resetAllMocks();
  // A new range per test, so the in-process cache never answers for another test.
  day++;
  const startDate = new Date(Date.UTC(2026, 0, day));
  const endDate = new Date(Date.UTC(2026, 0, day, 23, 59, 59));
  parseRequestMock.mockResolvedValue({ auth: {}, query: {}, error: undefined } as any);
  filtersMock.mockResolvedValue({ startDate, endDate, timezone: 'Asia/Dubai' } as any);
  canViewWebsiteMock.mockResolvedValue(true);
  connectedMock.mockResolvedValue(true);
  reportMock.mockResolvedValue(report);
});

test('returns the business report for the selected range', async () => {
  const response = await GET(request(), { params });

  expect(response.status).toBe(200);
  expect(await response.json()).toEqual({ connected: true, ...report });
  expect(reportMock.mock.calls[0][0]).toMatchObject({ timezone: 'Asia/Dubai' });
});

test('repeated requests for the same range reuse the report', async () => {
  await GET(request(), { params });
  await GET(request(), { params });

  expect(reportMock).toHaveBeenCalledTimes(1);
});

test('says when the PIKME database is not connected', async () => {
  connectedMock.mockResolvedValue(false);

  const response = await GET(request(), { params });

  expect(await response.json()).toEqual({ connected: false });
  expect(reportMock).not.toHaveBeenCalled();
});

test('needs view access', async () => {
  canViewWebsiteMock.mockResolvedValue(false);

  expect((await GET(request(), { params })).status).toBe(401);
  expect(reportMock).not.toHaveBeenCalled();
});

test('a slow or unreachable app database is a 503, not a crash', async () => {
  const log = vi.spyOn(console, 'log').mockImplementation(() => {});
  reportMock.mockRejectedValue(new Error('canceling statement due to statement timeout'));

  const response = await GET(request(), { params });

  expect(response.status).toBe(503);
  expect((await response.json()).error.code).toBe('business-unavailable');
  log.mockRestore();
});
