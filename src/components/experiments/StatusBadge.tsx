import { Badge, type BadgeProps } from '@/components/common/Badge';
import { useExperimentText } from './hooks';

export type ExperimentStatus = 'draft' | 'running' | 'paused' | 'completed';

const VARIANTS: Record<ExperimentStatus, BadgeProps['variant']> = {
  running: 'good',
  paused: 'warning',
  draft: 'gray',
  completed: 'gray',
};

export function StatusBadge({ status }: { status: ExperimentStatus }) {
  const text = useExperimentText();

  return (
    <Badge variant={VARIANTS[status]} dot={status === 'running' || status === 'paused'}>
      {text[status]}
    </Badge>
  );
}
