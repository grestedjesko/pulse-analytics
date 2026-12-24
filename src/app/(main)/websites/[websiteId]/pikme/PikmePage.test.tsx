import { useQuery } from '@tanstack/react-query';
import { endOfDay } from 'date-fns';
import { beforeEach, expect, test, vi } from 'vitest';
import { experimentText } from '@/lib/experiments/messages';
import { render, screen } from '@/test/render';
import { PikmePage, type PikmeView } from './PikmePage';

const get = vi.fn();

vi.mock('@/components/hooks/useApi', () => ({
  useApi: () => ({ get, useQuery }),
}));

const text = experimentText('en-US');

const day = (date: string) => ({
  day: date,
  revenue: 0,
  newRevenue: 0,
  renewalRevenue: 0,
  starsRevenue: 0,
  payments: 0,
  repeatPayments: 0,
  renewalPayments: 0,
  payers: 0,
  registrations: 0,
  generations: 0,
  activeUsers: 0,
  payingActiveUsers: 0,
  churnedSubscriptions: 0,
  subscriptionsAtStart: 0,
  newSubscriptions: 0,
});

const emptyReport = {
  connected: true,
  starsRate: 0,
  daily: [day('2026-07-01'), day('2026-07-02')],
  stacks: { sources: [], models: [] },
  totals: {
    revenue: 0,
    starsRevenue: 0,
    payments: 0,
    payers: 0,
    newPayers: 0,
    registrations: 0,
    generations: 0,
    failedGenerations: 0,
    activeUsers: 0,
    apiCostUsd: 0,
    adSpendUsd: 0,
    activeSubscriptions: 0,
  },
  products: [],
  methods: [],
  generationTypes: [],
  models: [],
  sources: [],
  cohorts: { depth: 0, registration: [], paying: [] },
};

const audience = [
  { day: '2026-07-01', dau: 0, wau: 0, mau: 0 },
  { day: '2026-07-02', dau: 0, wau: 0, mau: 0 },
];

function respond(business: () => Promise<unknown>) {
  get.mockImplementation((url: string) =>
    url.endsWith('/active-users') ? Promise.resolve(audience) : business(),
  );
}

const open = (view: PikmeView) => render(<PikmePage websiteId="w1" view={view} />);

beforeEach(() => {
  get.mockReset();
  localStorage.clear();
});

test('not connected: empty state, the audience block stays on Users', async () => {
  respond(() => Promise.resolve({ connected: false }));
  open('users');

  expect(await screen.findByText(text.businessNotConnected)).toBeInTheDocument();
  expect((await screen.findAllByText(text.mau)).length).toBeGreaterThan(0);
  expect(screen.getByRole('button', { name: text.period30 })).toHaveAttribute(
    'aria-pressed',
    'true',
  );
});

test('a failed report shows its own message, not the server one', async () => {
  respond(() =>
    Promise.reject(Object.assign(new Error('pg timeout'), { code: 'business-unavailable' })),
  );
  open('users');

  expect(await screen.findByText(text.businessUnavailable)).toBeInTheDocument();
  expect(screen.getByText(text.businessUnavailableHint)).toBeInTheDocument();
  expect(screen.queryByText(/pg timeout/)).not.toBeInTheDocument();
  expect(await screen.findByText(text.audience)).toBeInTheDocument();
});

test.each<PikmeView>([
  'summary',
  'revenue',
  'subscriptions',
  'users',
  'retention',
  'sources',
  'generations',
])('%s renders a project with no data', async view => {
  respond(() => Promise.resolve(emptyReport));
  const { container } = open(view);
  const loaded = {
    summary: text.churn,
    revenue: text.byProduct,
    subscriptions: text.expiredPerDay,
    users: text.purchaseConversion,
    retention: text.cohortsPaying,
    sources: text.bySource,
    generations: text.topModels,
  }[view];

  expect((await screen.findAllByText(loaded)).length).toBeGreaterThan(0);
  expect(container.textContent).not.toMatch(/NaN|Infinity|undefined/);
});

test('revenue is split into renewals, top-ups and first payments', async () => {
  const daily = [
    {
      ...day('2026-07-01'),
      revenue: 1000,
      newRevenue: 200,
      renewalRevenue: 500,
      payments: 6,
      repeatPayments: 4,
      renewalPayments: 1,
    },
    day('2026-07-02'),
  ];
  respond(() =>
    Promise.resolve({ ...emptyReport, daily, totals: { ...emptyReport.totals, revenue: 1000 } }),
  );
  const { user } = open('revenue');

  const chip = (name: string) => screen.findByRole('button', { name: new RegExp(`^${name}`) });

  expect(await chip(text.renewals)).toHaveTextContent('50%');
  expect(await chip(text.topups)).toHaveTextContent('30%');
  expect(await chip(text.newBuyers)).toHaveTextContent('20%');

  // Switched off, a part leaves the total the shares are counted from.
  await user.click(await chip(text.renewals));
  expect(await chip(text.renewals)).toHaveAttribute('aria-pressed', 'false');
  expect(await chip(text.topups)).toHaveTextContent('60%');
});

test('the summary asks up to the end of today, so the server cache can hit', async () => {
  respond(() => Promise.resolve({ connected: false }));
  open('summary');
  await screen.findByText(text.businessNotConnected);

  const [, params] = get.mock.calls[0];

  expect(params.endAt).toBe(+endOfDay(new Date()));
});
