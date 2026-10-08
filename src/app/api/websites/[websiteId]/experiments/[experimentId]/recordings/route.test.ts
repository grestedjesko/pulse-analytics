import { beforeEach, expect, test, vi } from 'vitest';
import { parseRequest } from '@/lib/request';
import { canViewWebsite } from '@/permissions';
import { getWebsiteExperiment } from '@/queries/prisma/experiment';
import { getVariationRecordings } from '@/queries/sql/experiments/getVariationRecordings';
import { GET } from './route';

vi.mock('@/lib/request', () => ({ parseRequest: vi.fn() }));
vi.mock('@/permissions', () => ({ canViewWebsite: vi.fn() }));
vi.mock('@/queries/prisma/experiment', () => ({ getWebsiteExperiment: vi.fn() }));
vi.mock('@/queries/sql/experiments/getVariationRecordings', () => ({
  getVariationRecordings: vi.fn(),
}));

const parseRequestMock = vi.mocked(parseRequest);
const canViewWebsiteMock = vi.mocked(canViewWebsite);
const getExperimentMock = vi.mocked(getWebsiteExperiment);
const recordingsMock = vi.mocked(getVariationRecordings);

const params = Promise.resolve({ websiteId: 'website-1', experimentId: 'exp-1' });
const request = () => new Request('http://localhost');

const experiment = {
  id: 'exp-1',
  key: 'topup-packages',
  startedAt: new Date('2026-10-01T00:00:00Z'),
  endedAt: null as Date | null,
  variations: [{ key: 'control' }, { key: 'new-packages' }],
};

const allow = (variation = 'control') => {
  parseRequestMock.mockResolvedValue({ auth: {}, query: { variation }, error: undefined } as any);
  canViewWebsiteMock.mockResolvedValue(true);
};

beforeEach(() => {
  vi.resetAllMocks();
  getExperimentMock.mockResolvedValue(experiment as any);
  recordingsMock.mockResolvedValue([{ id: 'visit-1' }] as any);
});

test('lists the recordings of a variation from the start until now', async () => {
  allow('new-packages');

  const response = await GET(request(), { params });

  expect(response.status).toBe(200);
  expect(await response.json()).toEqual({ data: [{ id: 'visit-1' }] });
  expect(recordingsMock).toHaveBeenCalledWith(
    'website-1',
    'topup-packages',
    'new-packages',
    experiment.startedAt,
    expect.any(Date),
  );
});

test('stops the window at the end of a completed experiment', async () => {
  allow();
  const endedAt = new Date('2026-10-05T00:00:00Z');
  getExperimentMock.mockResolvedValue({ ...experiment, endedAt } as any);

  await GET(request(), { params });

  expect(recordingsMock.mock.calls[0][4]).toEqual(endedAt);
});

test('an experiment that has not started has no recordings', async () => {
  allow();
  getExperimentMock.mockResolvedValue({ ...experiment, startedAt: null } as any);

  const response = await GET(request(), { params });

  expect(await response.json()).toEqual({ data: [] });
  expect(recordingsMock).not.toHaveBeenCalled();
});

test('rejects a variation the experiment does not have', async () => {
  allow('ghost');

  expect((await GET(request(), { params })).status).toBe(400);
  expect(recordingsMock).not.toHaveBeenCalled();
});

test('an unknown experiment is a 404', async () => {
  allow();
  getExperimentMock.mockResolvedValue(null);

  expect((await GET(request(), { params })).status).toBe(404);
});

test('recordings need view access', async () => {
  allow();
  canViewWebsiteMock.mockResolvedValue(false);

  expect((await GET(request(), { params })).status).toBe(401);
  expect(getExperimentMock).not.toHaveBeenCalled();
});
