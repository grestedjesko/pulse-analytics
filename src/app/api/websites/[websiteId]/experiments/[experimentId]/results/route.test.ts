import { beforeEach, expect, test, vi } from 'vitest';
import { analyzeExperimentRun } from '@/lib/experiments/analysis';
import { StatsEngineError } from '@/lib/experiments/stats';
import { parseRequest } from '@/lib/request';
import { canViewWebsite } from '@/permissions';
import {
  createExperimentSnapshot,
  getLatestExperimentSnapshot,
  getWebsiteExperiment,
} from '@/queries/prisma/experiment';
import { GET } from './route';

vi.mock('@/lib/request', () => ({ parseRequest: vi.fn() }));
vi.mock('@/permissions', () => ({ canViewWebsite: vi.fn() }));
vi.mock('@/lib/experiments/analysis', () => ({ analyzeExperimentRun: vi.fn() }));
vi.mock('@/queries/prisma/experiment', () => ({
  createExperimentSnapshot: vi.fn(),
  getLatestExperimentSnapshot: vi.fn(),
  getWebsiteExperiment: vi.fn(),
}));

const parseRequestMock = vi.mocked(parseRequest);
const canViewWebsiteMock = vi.mocked(canViewWebsite);
const analyzeMock = vi.mocked(analyzeExperimentRun);
const createSnapshotMock = vi.mocked(createExperimentSnapshot);
const latestSnapshotMock = vi.mocked(getLatestExperimentSnapshot);
const getExperimentMock = vi.mocked(getWebsiteExperiment);

const params = Promise.resolve({ websiteId: 'website-1', experimentId: 'exp-1' });
const request = () => new Request('http://localhost');

const running = {
  id: 'exp-1',
  status: 'running',
  startedAt: new Date('2026-10-01T00:00:00Z'),
  endedAt: null,
};

const computed = {
  startDate: running.startedAt,
  endDate: new Date(),
  exposures: { variations: { control: 10 }, multipleExposures: 0 },
  results: [],
};

const minutesAgo = (minutes: number) => new Date(Date.now() - minutes * 60_000);

const allow = (query: Record<string, string> = {}) => {
  parseRequestMock.mockResolvedValue({ auth: {}, query, error: undefined } as any);
  canViewWebsiteMock.mockResolvedValue(true);
};

beforeEach(() => {
  vi.resetAllMocks();
  getExperimentMock.mockResolvedValue(running as any);
  analyzeMock.mockResolvedValue(computed as any);
  createSnapshotMock.mockImplementation(async (data: any) => ({ ...data, id: 'snap-new' }));
});

test('returns a recent snapshot without recomputing', async () => {
  allow();
  latestSnapshotMock.mockResolvedValue({ id: 'snap-1', createdAt: minutesAgo(10) } as any);

  const response = await GET(request(), { params });

  expect(response.status).toBe(200);
  expect((await response.json()).snapshot.id).toBe('snap-1');
  expect(analyzeMock).not.toHaveBeenCalled();
});

test('computes and stores a snapshot when there is none', async () => {
  allow();
  latestSnapshotMock.mockResolvedValue(null);

  const response = await GET(request(), { params });
  const body = await response.json();

  expect(response.status).toBe(200);
  expect(analyzeMock.mock.calls[0][0]).toEqual(running);
  expect(createSnapshotMock).toHaveBeenCalledWith({
    id: expect.any(String),
    experimentId: 'exp-1',
    ...computed,
  });
  expect(body.snapshot.id).toBe('snap-new');
});

test('overall results use the overall snapshot', async () => {
  allow();
  latestSnapshotMock.mockResolvedValue(null);

  await GET(request(), { params });

  expect(latestSnapshotMock).toHaveBeenCalledWith('exp-1', null);
  expect(analyzeMock.mock.calls[0][2]).toBeUndefined();
});

test('dimension=os computes and caches a breakdown by platform', async () => {
  allow({ dimension: 'os' });
  latestSnapshotMock.mockResolvedValue(null);
  analyzeMock.mockResolvedValue({ ...computed, dimension: 'os' } as any);

  await GET(request(), { params });

  expect(latestSnapshotMock).toHaveBeenCalledWith('exp-1', 'os');
  expect(analyzeMock).toHaveBeenCalledWith(running, expect.any(Date), 'os');
  expect(createSnapshotMock.mock.calls[0][0]).toMatchObject({ dimension: 'os' });
});

test('recomputes a snapshot older than an hour', async () => {
  allow();
  latestSnapshotMock.mockResolvedValue({ id: 'snap-1', createdAt: minutesAgo(61) } as any);

  await GET(request(), { params });

  expect(analyzeMock).toHaveBeenCalled();
});

test('refresh=1 recomputes even a recent snapshot', async () => {
  allow({ refresh: '1' });
  latestSnapshotMock.mockResolvedValue({ id: 'snap-1', createdAt: minutesAgo(1) } as any);

  await GET(request(), { params });

  expect(analyzeMock).toHaveBeenCalled();
});

test('a completed experiment keeps the snapshot that covers its whole run', async () => {
  allow();
  const endedAt = new Date('2026-10-05T00:00:00Z');
  getExperimentMock.mockResolvedValue({ ...running, status: 'completed', endedAt } as any);
  latestSnapshotMock.mockResolvedValue({
    id: 'final',
    endDate: endedAt,
    createdAt: minutesAgo(60 * 24 * 7),
  } as any);

  const response = await GET(request(), { params });

  expect((await response.json()).snapshot.id).toBe('final');
  expect(analyzeMock).not.toHaveBeenCalled();
});

test('an experiment that has not started has no results yet', async () => {
  allow();
  getExperimentMock.mockResolvedValue({ ...running, status: 'draft', startedAt: null } as any);

  const response = await GET(request(), { params });

  expect(response.status).toBe(200);
  expect(await response.json()).toEqual({ snapshot: null });
  expect(analyzeMock).not.toHaveBeenCalled();
});

test('a stats engine failure is reported as 502 with its message', async () => {
  allow();
  latestSnapshotMock.mockResolvedValue(null);
  analyzeMock.mockRejectedValue(new StatsEngineError('Stats engine returned 400: bad input'));

  const response = await GET(request(), { params });

  expect(response.status).toBe(502);
  // Same error shape as the other API responses, which the UI reads as error.message.
  expect((await response.json()).error).toEqual({
    message: 'Stats engine returned 400: bad input',
    code: 'stats-engine',
    status: 502,
  });
  expect(createSnapshotMock).not.toHaveBeenCalled();
});

test('a stats engine failure falls back to the last saved snapshot', async () => {
  allow({ refresh: '1' });
  latestSnapshotMock.mockResolvedValue({ id: 'snap-1', createdAt: minutesAgo(90) } as any);
  analyzeMock.mockRejectedValue(new StatsEngineError('Stats engine is unreachable: fetch failed'));

  const response = await GET(request(), { params });
  const body = await response.json();

  expect(response.status).toBe(200);
  expect(body.snapshot.id).toBe('snap-1');
  expect(body.engineError).toBe('Stats engine is unreachable: fetch failed');
});

test('an unknown experiment is a 404', async () => {
  allow();
  getExperimentMock.mockResolvedValue(null);

  expect((await GET(request(), { params })).status).toBe(404);
});

test('results need view access', async () => {
  allow();
  canViewWebsiteMock.mockResolvedValue(false);

  expect((await GET(request(), { params })).status).toBe(401);
  expect(getExperimentMock).not.toHaveBeenCalled();
});
