import { beforeEach, expect, test, vi } from 'vitest';
import { parseRequest } from '@/lib/request';
import { canViewWebsite } from '@/permissions';
import { getWebsiteExperiment } from '@/queries/prisma/experiment';
import { getExperimentDaily } from '@/queries/sql/experiments/getExperimentDaily';
import { GET } from './route';

vi.mock('@/lib/request', () => ({ parseRequest: vi.fn() }));
vi.mock('@/permissions', () => ({ canViewWebsite: vi.fn() }));
vi.mock('@/queries/prisma/experiment', () => ({ getWebsiteExperiment: vi.fn() }));
vi.mock('@/queries/sql/experiments/getExperimentDaily', () => ({
  getExperimentDaily: vi.fn(),
}));

const parseRequestMock = vi.mocked(parseRequest);
const canViewWebsiteMock = vi.mocked(canViewWebsite);
const getExperimentMock = vi.mocked(getWebsiteExperiment);
const dailyMock = vi.mocked(getExperimentDaily);

const params = Promise.resolve({ websiteId: 'website-1', experimentId: 'exp-1' });
const request = () => new Request('http://localhost');

const paid = { id: 'paid', name: 'Paid', role: 'primary', type: 'event', event: 'paid' };
const opened = { id: 'opened', name: 'Opened', role: 'secondary', type: 'event', event: 'open' };

const experiment = {
  id: 'exp-1',
  key: 'topup-packages',
  startedAt: new Date('2026-10-01T00:00:00Z'),
  endedAt: null as Date | null,
  metrics: [opened, paid],
};

const rows = [{ day: '2026-10-01', variation: 'control', users: 1, value: 0 }];

const allow = (query: Record<string, string> = {}) => {
  parseRequestMock.mockResolvedValue({ auth: {}, query, error: undefined } as any);
  canViewWebsiteMock.mockResolvedValue(true);
};

beforeEach(() => {
  vi.resetAllMocks();
  getExperimentMock.mockResolvedValue(experiment as any);
  dailyMock.mockResolvedValue(rows);
});

test('charts the primary metric by default, in the requested time zone', async () => {
  allow({ timezone: 'Europe/Moscow' });

  const response = await GET(request(), { params });

  expect(response.status).toBe(200);
  expect(await response.json()).toEqual({
    metric: { id: 'paid', name: 'Paid', type: 'event' },
    days: rows,
  });
  expect(dailyMock).toHaveBeenCalledWith(
    'website-1',
    'topup-packages',
    paid,
    experiment.startedAt,
    expect.any(Date),
    'Europe/Moscow',
  );
});

test('charts the requested metric, days in UTC without a time zone', async () => {
  allow({ metric: 'opened' });

  await GET(request(), { params });

  expect(dailyMock.mock.calls[0][2]).toEqual(opened);
  expect(dailyMock.mock.calls[0][5]).toBe('UTC');
});

test('an experiment without metrics charts participants only', async () => {
  allow();
  getExperimentMock.mockResolvedValue({ ...experiment, metrics: null } as any);

  const response = await GET(request(), { params });

  expect((await response.json()).metric).toBeNull();
  expect(dailyMock.mock.calls[0][2]).toBeNull();
});

test('stops the series at the end of a completed experiment', async () => {
  allow();
  const endedAt = new Date('2026-10-05T00:00:00Z');
  getExperimentMock.mockResolvedValue({ ...experiment, endedAt } as any);

  await GET(request(), { params });

  expect(dailyMock.mock.calls[0][4]).toEqual(endedAt);
});

test('an experiment that has not started has no days', async () => {
  allow();
  getExperimentMock.mockResolvedValue({ ...experiment, startedAt: null } as any);

  const response = await GET(request(), { params });

  expect((await response.json()).days).toEqual([]);
  expect(dailyMock).not.toHaveBeenCalled();
});

test('rejects a metric the experiment does not have', async () => {
  allow({ metric: 'ghost' });

  expect((await GET(request(), { params })).status).toBe(400);
});

test('an unknown experiment is a 404', async () => {
  allow();
  getExperimentMock.mockResolvedValue(null);

  expect((await GET(request(), { params })).status).toBe(404);
});

test('the series needs view access', async () => {
  allow();
  canViewWebsiteMock.mockResolvedValue(false);

  expect((await GET(request(), { params })).status).toBe(401);
  expect(getExperimentMock).not.toHaveBeenCalled();
});
