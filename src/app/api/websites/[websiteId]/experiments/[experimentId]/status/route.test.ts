import { beforeEach, expect, test, vi } from 'vitest';
import { parseRequest } from '@/lib/request';
import { canUpdateWebsite } from '@/permissions';
import {
  completeExperiment,
  getActiveFlagExperiment,
  getWebsiteExperiment,
  updateExperiment,
} from '@/queries/prisma/experiment';
import { POST } from './route';

vi.mock('@/lib/request', () => ({ parseRequest: vi.fn() }));

vi.mock('@/permissions', () => ({ canUpdateWebsite: vi.fn() }));

vi.mock('@/queries/prisma/experiment', () => ({
  completeExperiment: vi.fn(),
  getActiveFlagExperiment: vi.fn(),
  getWebsiteExperiment: vi.fn(),
  updateExperiment: vi.fn(),
}));

const parseRequestMock = vi.mocked(parseRequest);
const canUpdateWebsiteMock = vi.mocked(canUpdateWebsite);
const completeExperimentMock = vi.mocked(completeExperiment);
const getActiveFlagExperimentMock = vi.mocked(getActiveFlagExperiment);
const getWebsiteExperimentMock = vi.mocked(getWebsiteExperiment);
const updateExperimentMock = vi.mocked(updateExperiment);

const params = Promise.resolve({ websiteId: 'website-1', experimentId: 'exp-1' });
const request = () => new Request('http://localhost', { method: 'POST' });

const experiment = {
  id: 'exp-1',
  flagId: 'flag-1',
  key: 'topup-packages',
  status: 'draft',
  coverage: 1,
  startedAt: null,
  variations: [
    { key: 'control', name: 'Control', value: 'old', weight: 50 },
    { key: 'new-packages', name: 'New packages', value: 'new', weight: 50 },
  ],
};

const allow = (body: unknown) => {
  parseRequestMock.mockResolvedValue({ auth: {}, body, error: undefined } as any);
  canUpdateWebsiteMock.mockResolvedValue(true);
};

beforeEach(() => {
  vi.resetAllMocks();
});

test('starting a draft records the start time', async () => {
  allow({ status: 'running' });
  getWebsiteExperimentMock.mockResolvedValue(experiment as any);
  getActiveFlagExperimentMock.mockResolvedValue(null);

  const response = await POST(request(), { params });

  expect(response.status).toBe(200);
  expect(updateExperimentMock).toHaveBeenCalledWith('exp-1', {
    status: 'running',
    startedAt: expect.any(Date),
  });
});

test('a flag runs only one experiment at a time', async () => {
  allow({ status: 'running' });
  getWebsiteExperimentMock.mockResolvedValue(experiment as any);
  getActiveFlagExperimentMock.mockResolvedValue({ id: 'exp-2' } as any);

  const response = await POST(request(), { params });

  expect(response.status).toBe(400);
  expect(getActiveFlagExperimentMock).toHaveBeenCalledWith('flag-1');
  expect(updateExperimentMock).not.toHaveBeenCalled();
});

test('resuming a paused experiment is not blocked by itself', async () => {
  allow({ status: 'running' });
  getWebsiteExperimentMock.mockResolvedValue({
    ...experiment,
    status: 'paused',
    startedAt: new Date('2026-10-01'),
  } as any);
  getActiveFlagExperimentMock.mockResolvedValue({ id: 'exp-1' } as any);

  const response = await POST(request(), { params });

  expect(response.status).toBe(200);
  expect(updateExperimentMock).toHaveBeenCalledWith('exp-1', { status: 'running' });
});

test('completing with a winner rolls its value out through the flag', async () => {
  allow({ status: 'completed', winner: 'new-packages' });
  const running = { ...experiment, status: 'running' };
  getWebsiteExperimentMock.mockResolvedValue(running as any);
  completeExperimentMock.mockResolvedValue({ ...running, status: 'completed' } as any);

  const response = await POST(request(), { params });

  expect(response.status).toBe(200);
  expect(completeExperimentMock).toHaveBeenCalledWith(
    running,
    { status: 'completed', endedAt: expect.any(Date), winner: 'new-packages' },
    experiment.variations[1],
  );
});

test('completing without a winner leaves the flag alone', async () => {
  allow({ status: 'completed', winner: null });
  getWebsiteExperimentMock.mockResolvedValue({ ...experiment, status: 'paused' } as any);
  completeExperimentMock.mockResolvedValue({ ...experiment, status: 'completed' } as any);

  expect((await POST(request(), { params })).status).toBe(200);
  expect(completeExperimentMock.mock.calls[0][1].winner).toBeNull();
  expect(completeExperimentMock.mock.calls[0][2]).toBeUndefined();
});

test('completing twice at once is a 400 for the second', async () => {
  allow({ status: 'completed', winner: 'new-packages' });
  getWebsiteExperimentMock.mockResolvedValue({ ...experiment, status: 'running' } as any);
  completeExperimentMock.mockResolvedValue(null);

  expect((await POST(request(), { params })).status).toBe(400);
});

test('an invalid transition is a 400', async () => {
  allow({ status: 'paused' });
  getWebsiteExperimentMock.mockResolvedValue(experiment as any);

  expect((await POST(request(), { params })).status).toBe(400);
  expect(updateExperimentMock).not.toHaveBeenCalled();
});

test('an unknown experiment is a 404', async () => {
  allow({ status: 'running' });
  getWebsiteExperimentMock.mockResolvedValue(null);

  expect((await POST(request(), { params })).status).toBe(404);
});

test('changing status needs update access', async () => {
  allow({ status: 'running' });
  canUpdateWebsiteMock.mockResolvedValue(false);

  expect((await POST(request(), { params })).status).toBe(401);
  expect(updateExperimentMock).not.toHaveBeenCalled();
});
