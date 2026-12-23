import { Button, Column, Radio, RadioGroup, Row, Text } from '@umami/react-zen';
import { useState } from 'react';
import { useExperimentResultsQuery, useExperimentText } from '@/components/experiments/hooks';
import { useUpdateQuery } from '@/components/hooks';
import { buildMetricViews, formatChance } from '@/lib/experiments/present';
import type { ExperimentRecord } from '../ExperimentEditForm';

// Variation keys start with a letter or digit, so this cannot clash with one.
const NO_WINNER = '-';

export function FinishExperimentForm({
  websiteId,
  experiment,
  refresh = 0,
  onClose,
}: {
  websiteId: string;
  experiment: ExperimentRecord;
  refresh?: number;
  onClose?: () => void;
}) {
  const text = useExperimentText();
  const { mutate, isPending, error, touch } = useUpdateQuery(
    `/websites/${websiteId}/experiments/${experiment.id}/status`,
  );
  // Only a hint for the choice: finishing works without any results.
  const { data } = useExperimentResultsQuery(websiteId, experiment.id, refresh);
  const primary = data?.snapshot
    ? buildMetricViews(experiment, data.snapshot.results).find(view => view.role === 'primary')
    : undefined;
  const [choice, setChoice] = useState<string>();
  const selected = choice ?? primary?.leader ?? '';

  const confirm = () =>
    mutate(
      { status: 'completed', winner: selected === NO_WINNER ? null : selected },
      {
        onSuccess: () => {
          touch('experiments');
          touch('flags');
          onClose?.();
        },
      },
    );

  return (
    <Column gap="4">
      <Text>{text.finishHint}</Text>
      <RadioGroup label={text.finishWinner} value={selected} onChange={setChoice}>
        {experiment.variations.map(variation => {
          const view = primary?.variations.find(v => v.key === variation.key);

          return (
            <Radio key={variation.key} value={variation.key}>
              {variation.name || variation.key}
              {view && !view.isControl && view.chanceToWin != null && (
                <Text color="muted">
                  {` ${text.chanceToWin.toLowerCase()} ${formatChance(view.chanceToWin)}`}
                </Text>
              )}
            </Radio>
          );
        })}
        <Radio value={NO_WINNER}>{text.finishNoWinner}</Radio>
      </RadioGroup>
      {selected === NO_WINNER && <Text color="muted">{text.finishNoWinnerHint}</Text>}
      {error && <Text role="alert">{error.message}</Text>}
      <Row justifyContent="flex-end" gap="3">
        <Button onPress={onClose} isDisabled={isPending}>
          {text.cancel}
        </Button>
        <Button variant="primary" isDisabled={!selected || isPending} onPress={confirm}>
          {selected === NO_WINNER ? text.finishOnly : text.finishAndRollOut}
        </Button>
      </Row>
    </Column>
  );
}
