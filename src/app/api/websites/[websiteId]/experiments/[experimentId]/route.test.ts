import { beforeEach, expect, test, vi } from 'vitest';
import { parseRequest } from '@/lib/request';
import { canUpdateWebsite, canViewWebsite } from '@/permissions';
import {
  deleteExperiment,
  getWebsiteExperiment,
  getWebsiteExperimentByKey,
  updateExperiment,
} from '@/queries/prisma/experiment';
import { DELETE, GET, POST } from './route';

vi.mock('@/lib/request', () => ({ parseRequest: vi.fn() }));

vi.mock('@/permissions', () => ({
  canUpdateWebsite: vi.fn(),
  canViewWebsite: vi.fn(),
}));

vi.mock('@/queries/prisma/experiment', () => ({
  deleteExperiment: vi.fn(),
  getWebsiteExperiment: vi.fn(),
  getWebsiteExperimentByKey: vi.fn(),
  updateExperiment: vi.fn(),
}));

const parseRequestMock = vi.mocked(parseRequest);
const canUpdateWebsiteMock = vi.mocked(canUpdateWebsite);
const canViewWebsiteMock = vi.mocked(canViewWebsite);
const deleteExperimentMock = vi.mocked(deleteExperiment);
const getWebsiteExperimentMock = vi.mocked(getWebsiteExperiment);
const getWebsiteExperimentByKeyMock = vi.mocked(getWebsiteExperimentByKey);
const updateExperimentMock = vi.mocked(updateExperiment);

const params = Promise.resolve({ websiteId: 'website-1', experimentId: 'exp-1' });
const auth = { user: { id: 'user-1' } };
const request = () => new Request('http://localhost');

const variations = [
  { key: 'control', name: 'Control', value: 'old', weight: 50 },
  { key: 'new-packages', name: 'New packages', value: 'new', weight: 50 },
];

const experiment = {
  id: 'exp-1',
  flagId: 'flag-1',
  key: 'topup-packages',
  name: 'Top-up packages',
  status: 'draft',
  coverage: 1,
  variations,
  startedAt: null,
};

const allow = (body?: unknown) => {
  parseRequestMock.mockResolvedValue({ auth, body, error: undefined } as any);
  canViewWebsiteMock.mockResolvedValue(true);
  canUpdateWebsiteMock.mockResolvedValue(true);
};

beforeEach(() => {
  vi.resetAllMocks();
});

test('GET returns the experiment', async () => {
  allow();
  getWebsiteExperimentMock.mockResolvedValue(experiment as any);

  const response = await GET(request(), { params });

  expect(response.status).toBe(200);
  expect(getWebsiteExperimentMock).toHaveBeenCalledWith('website-1', 'exp-1');
});

test('GET returns 404 for an experiment of another website', async () => {
  allow();
  getWebsiteExperimentMock.mockResolvedValue(null);

  expect((await GET(request(), { params })).status).toBe(404);
});

test('POST edits a draft, including its variations', async () => {
  const changes = { name: 'Renamed', coverage: 0.5, variations };
  allow(changes);
  getWebsiteExperimentMock.mockResolvedValue(experiment as any);
  updateExperimentMock.mockResolvedValue({ ...experiment, ...changes } as any);

  const response = await POST(request(), { params });

  expect(response.status).toBe(200);
  expect(updateExperimentMock).toHaveBeenCalledWith('exp-1', changes);
});

test('POST renames a running experiment', async () => {
  allow({ name: 'Renamed', hypothesis: 'Better' });
  getWebsiteExperimentMock.mockResolvedValue({ ...experiment, status: 'running' } as any);

  const response = await POST(request(), { params });

  expect(response.status).toBe(200);
  expect(updateExperimentMock).toHaveBeenCalledWith('exp-1', {
    name: 'Renamed',
    hypothesis: 'Better',
  });
});

test('POST refuses to change the weights of a running experiment', async () => {
  allow({ variations: [variations[0], { ...variations[1], weight: 80 }] });
  getWebsiteExperimentMock.mockResolvedValue({ ...experiment, status: 'running' } as any);

  const response = await POST(request(), { params });

  expect(response.status).toBe(400);
  expect(updateExperimentMock).not.toHaveBeenCalled();
});

test('POST refuses a new key the website already uses', async () => {
  allow({ key: 'taken' });
  getWebsiteExperimentMock.mockResolvedValue(experiment as any);
  getWebsiteExperimentByKeyMock.mockResolvedValue({ id: 'other' } as any);

  expect((await POST(request(), { params })).status).toBe(400);
  expect(updateExperimentMock).not.toHaveBeenCalled();
});

test('POST is unauthorized without update access', async () => {
  allow({ name: 'Renamed' });
  canUpdateWebsiteMock.mockResolvedValue(false);

  expect((await POST(request(), { params })).status).toBe(401);
  expect(updateExperimentMock).not.toHaveBeenCalled();
});

test('DELETE removes a draft', async () => {
  allow();
  getWebsiteExperimentMock.mockResolvedValue(experiment as any);

  expect((await DELETE(request(), { params })).status).toBe(200);
  expect(deleteExperimentMock).toHaveBeenCalledWith('exp-1');
});

test.each(['running', 'paused', 'completed'])('DELETE keeps a %s experiment', async status => {
  allow();
  getWebsiteExperimentMock.mockResolvedValue({ ...experiment, status } as any);

  expect((await DELETE(request(), { params })).status).toBe(400);
  expect(deleteExperimentMock).not.toHaveBeenCalled();
});
