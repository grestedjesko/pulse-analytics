import { beforeEach, describe, expect, test, vi } from 'vitest';
import { TEXT } from '@/lib/experiments/messages';
import { render, screen } from '@/test/render';
import type { ExperimentRecord } from '../ExperimentEditForm';
import { FinishExperimentForm } from './FinishExperimentForm';

const mutate = vi.fn();
const results = vi.fn();
let error: Error | null = null;

vi.mock('@/components/experiments/hooks', () => ({
  useExperimentText: () => TEXT.en,
  useExperimentResultsQuery: () => ({ data: results() }),
}));

vi.mock('@/components/hooks', () => ({
  useUpdateQuery: () => ({ mutate, error, isPending: false, touch: vi.fn() }),
}));

const experiment = {
  id: 'e1',
  variations: [
    { key: 'control', name: 'Control', value: 'old', weight: 50 },
    { key: 'variant', name: 'New', value: 'new', weight: 50 },
  ],
  metrics: [{ id: 'paid', name: 'Paid', type: 'event', role: 'primary', event: 'paid' }],
} as ExperimentRecord;

const snapshot = (chanceToWin: number) => ({
  snapshot: {
    results: [
      {
        metricId: 'paid',
        error: null,
        dimensions: [{ dimension: 'All', srm: 0.5, variations: [{}, { chanceToWin }] }],
      },
    ],
  },
});

const renderForm = () => render(<FinishExperimentForm websiteId="w1" experiment={experiment} />);

describe('FinishExperimentForm', () => {
  beforeEach(() => {
    mutate.mockReset();
    results.mockReturnValue(undefined);
    error = null;
  });

  test('nothing is chosen for the user without a leader', () => {
    renderForm();

    expect(screen.getByRole('button', { name: TEXT.en.finishAndRollOut })).toBeDisabled();
  });

  test('preselects the leader and sends it as the winner', async () => {
    results.mockReturnValue(snapshot(0.97));
    const { user } = renderForm();

    expect(screen.getByText(/97\.0%/)).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: TEXT.en.finishAndRollOut }));

    expect(mutate.mock.calls[0][0]).toEqual({ status: 'completed', winner: 'variant' });
  });

  test('sends a null winner to finish without a rollout', async () => {
    results.mockReturnValue(snapshot(0.97));
    const { user } = renderForm();

    await user.click(screen.getByText(TEXT.en.finishNoWinner));
    await user.click(screen.getByRole('button', { name: TEXT.en.finishOnly }));

    expect(mutate.mock.calls[0][0]).toEqual({ status: 'completed', winner: null });
  });

  test('shows a server error in the dialog', () => {
    error = new Error('Cannot move an experiment.');
    renderForm();

    expect(screen.getByRole('alert')).toHaveTextContent('Cannot move an experiment.');
  });
});
