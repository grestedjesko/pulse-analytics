import { beforeEach, expect, test, vi } from 'vitest';
import { parseRequest } from '@/lib/request';
import { canUpdateWebsite, canViewWebsite } from '@/permissions';
import {
  createExperiment,
  createExperimentWithFlag,
  getWebsiteExperimentByKey,
  getWebsiteExperiments,
  getWebsiteFlag,
  getWebsiteFlagByKey,
} from '@/queries/prisma/experiment';
import { GET, POST } from './route';

vi.mock('@/lib/request', () => ({ parseRequest: vi.fn() }));

vi.mock('@/permissions', () => ({
  canUpdateWebsite: vi.fn(),
  canViewWebsite: vi.fn(),
}));

vi.mock('@/queries/prisma/experiment', () => ({
  createExperiment: vi.fn(),
  createExperimentWithFlag: vi.fn(),
  getWebsiteExperimentByKey: vi.fn(),
  getWebsiteExperiments: vi.fn(),
  getWebsiteFlag: vi.fn(),
  getWebsiteFlagByKey: vi.fn(),
}));

const parseRequestMock = vi.mocked(parseRequest);
const canUpdateWebsiteMock = vi.mocked(canUpdateWebsite);
const canViewWebsiteMock = vi.mocked(canViewWebsite);
const createExperimentMock = vi.mocked(createExperiment);
const getWebsiteExperimentByKeyMock = vi.mocked(getWebsiteExperimentByKey);
const getWebsiteExperimentsMock = vi.mocked(getWebsiteExperiments);
const getWebsiteFlagMock = vi.mocked(getWebsiteFlag);

const params = Promise.resolve({ websiteId: 'website-1' });
const auth = { user: { id: 'user-1' } };
const request = () => new Request('http://localhost');

const body = {
  flagId: 'flag-1',
  key: 'topup-packages',
  name: 'Top-up packages',
  hypothesis: 'Fewer packages convert better',
  coverage: 1,
  variations: [
    { key: 'control', name: 'Control', value: 'old', weight: 50 },
    { key: 'new-packages', name: 'New packages', value: 'new', weight: 50 },
  ],
};

beforeEach(() => {
  vi.resetAllMocks();
});

test('GET lists the experiments of a viewable website', async () => {
  parseRequestMock.mockResolvedValue({ auth, error: undefined } as any);
  canViewWebsiteMock.mockResolvedValue(true);
  getWebsiteExperimentsMock.mockResolvedValue([
    { id: 'exp-1', variations: [{ key: 'control' }], metrics: [], snapshots: [] },
    {
      id: 'exp-2',
      variations: [{ key: 'control' }],
      metrics: [],
      snapshots: [{ exposures: { variations: { control: 7 } }, results: [] }],
    },
  ] as any);

  const response = await GET(request(), { params });

  expect(response.status).toBe(200);
  // The raw snapshot stays on the server, only its summary goes out.
  expect(await response.json()).toEqual({
    data: [
      { id: 'exp-1', variations: [{ key: 'control' }], metrics: [], summary: null },
      {
        id: 'exp-2',
        variations: [{ key: 'control' }],
        metrics: [],
        summary: { participants: 7, best: null },
      },
    ],
  });
});

test('GET is unauthorized without view access', async () => {
  parseRequestMock.mockResolvedValue({ auth, error: undefined } as any);
  canViewWebsiteMock.mockResolvedValue(false);

  expect((await GET(request(), { params })).status).toBe(401);
  expect(getWebsiteExperimentsMock).not.toHaveBeenCalled();
});

test('POST creates a draft experiment on a flag of the website', async () => {
  parseRequestMock.mockResolvedValue({ auth, body, error: undefined } as any);
  canUpdateWebsiteMock.mockResolvedValue(true);
  getWebsiteFlagMock.mockResolvedValue({ id: 'flag-1' } as any);
  getWebsiteExperimentByKeyMock.mockResolvedValue(null);
  createExperimentMock.mockResolvedValue({ id: 'exp-1' } as any);

  const response = await POST(request(), { params });

  expect(response.status).toBe(200);
  expect(getWebsiteFlagMock).toHaveBeenCalledWith('website-1', 'flag-1');
  expect(createExperimentMock).toHaveBeenCalledWith({
    id: expect.any(String),
    websiteId: 'website-1',
    createdBy: 'user-1',
    status: 'draft',
    ...body,
  });
});

test('POST without a flag creates one with the experiment key', async () => {
  const { flagId: _, ...withoutFlag } = body;
  parseRequestMock.mockResolvedValue({ auth, body: withoutFlag, error: undefined } as any);
  canUpdateWebsiteMock.mockResolvedValue(true);
  vi.mocked(getWebsiteFlagByKey).mockResolvedValue(null);
  vi.mocked(createExperimentWithFlag).mockResolvedValue({ id: 'exp-1' } as any);

  expect((await POST(request(), { params })).status).toBe(200);
  expect(vi.mocked(createExperimentWithFlag).mock.calls[0]).toEqual([
    expect.objectContaining({ key: 'topup-packages', defaultValue: 'old', enabled: true }),
    expect.objectContaining({ key: 'topup-packages', status: 'draft' }),
  ]);
});

test('POST without a flag does not take over an existing one', async () => {
  const { flagId: _, ...withoutFlag } = body;
  parseRequestMock.mockResolvedValue({ auth, body: withoutFlag, error: undefined } as any);
  canUpdateWebsiteMock.mockResolvedValue(true);
  vi.mocked(getWebsiteFlagByKey).mockResolvedValue({ id: 'flag-1' } as any);

  expect((await POST(request(), { params })).status).toBe(400);
  expect(createExperimentWithFlag).not.toHaveBeenCalled();
});

test('POST rejects a flag that does not belong to the website', async () => {
  parseRequestMock.mockResolvedValue({ auth, body, error: undefined } as any);
  canUpdateWebsiteMock.mockResolvedValue(true);
  getWebsiteFlagMock.mockResolvedValue(null);

  expect((await POST(request(), { params })).status).toBe(400);
  expect(createExperimentMock).not.toHaveBeenCalled();
});

test('POST rejects a key the website already uses', async () => {
  parseRequestMock.mockResolvedValue({ auth, body, error: undefined } as any);
  canUpdateWebsiteMock.mockResolvedValue(true);
  getWebsiteFlagMock.mockResolvedValue({ id: 'flag-1' } as any);
  getWebsiteExperimentByKeyMock.mockResolvedValue({ id: 'other' } as any);

  expect((await POST(request(), { params })).status).toBe(400);
  expect(createExperimentMock).not.toHaveBeenCalled();
});

test('POST is unauthorized without update access', async () => {
  parseRequestMock.mockResolvedValue({ auth, body, error: undefined } as any);
  canUpdateWebsiteMock.mockResolvedValue(false);

  expect((await POST(request(), { params })).status).toBe(401);
  expect(createExperimentMock).not.toHaveBeenCalled();
});
