'use client';
import { Heading, Icon, Row } from '@umami/react-zen';
import { LinkButton } from '@/components/common/LinkButton';
import { useExperimentText } from '@/components/experiments/hooks';
import { useDateRange, useNavigation } from '@/components/hooks';
import { Settings } from '@/components/icons';
import styles from './pikme.module.css';

// The one header of every page: the section on the left, a few period buttons
// and the site settings on the right. Periods are Umami date values, so every
// existing query keeps reading them from the URL.
const PERIODS = ['0day', '7day', '30day', '90day'] as const;

export function PageBar({
  websiteId,
  title,
  withPeriod = true,
}: {
  websiteId: string;
  title: string;
  withPeriod?: boolean;
}) {
  const text = useExperimentText();
  const { router, updateParams, renderUrl } = useNavigation();
  const { dateRange, offset } = useDateRange();
  const current = Number(offset) === 0 ? dateRange.value : '';
  const labels: Record<(typeof PERIODS)[number], string> = {
    '0day': text.periodToday,
    '7day': text.period7,
    '30day': text.period30,
    '90day': text.period90,
  };

  return (
    <Row alignItems="center" justifyContent="space-between" gap="3" wrap="wrap">
      <Heading size="xl">{title}</Heading>
      <Row alignItems="center" gap="2">
        {withPeriod && (
          <div className={styles.periods}>
            {PERIODS.map(value => (
              <button
                key={value}
                type="button"
                className={`${styles.period} ${current === value ? styles.periodOn : ''}`}
                aria-pressed={current === value}
                onClick={() =>
                  router.push(updateParams({ date: value, offset: undefined, unit: undefined }))
                }
              >
                {labels[value]}
              </button>
            ))}
          </div>
        )}
        <LinkButton
          href={renderUrl(`/websites/${websiteId}/settings`, false)}
          variant="quiet"
          aria-label={text.settings}
        >
          <Icon>
            <Settings />
          </Icon>
        </LinkButton>
      </Row>
    </Row>
  );
}
