'use client';
import { PageTitle } from '@/components/common/PageTitle';
import { useExperimentText } from '@/components/experiments/hooks';
import { useNavigation } from '@/components/hooks';
import { FilterButtons } from '@/components/input/FilterButtons';
import { PERIODS, usePeriod } from './usePeriod';

// The heading of a business page with its period buttons. Periods are Umami
// date values, so every existing query keeps reading them from the URL.
export function PageBar({
  title,
  figure,
  description,
  withPeriod = true,
}: {
  title: string;
  figure?: string;
  description?: string;
  withPeriod?: boolean;
}) {
  const text = useExperimentText();
  const { router, updateParams } = useNavigation();
  const { value } = usePeriod();
  const labels: Record<(typeof PERIODS)[number], string> = {
    '0day': text.periodToday,
    '7day': text.period7,
    '30day': text.period30,
    '90day': text.period90,
  };

  return (
    <PageTitle title={title} figure={figure} description={description}>
      {withPeriod && (
        <FilterButtons
          items={PERIODS.map(id => ({ id, label: labels[id] }))}
          value={value}
          onChange={date => router.push(updateParams({ date, offset: undefined, unit: undefined }))}
        />
      )}
    </PageTitle>
  );
}
