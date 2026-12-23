import { Tooltip, TooltipTrigger } from '@umami/react-zen';
import { useSpring, useTransform } from 'motion/react';
import { type ReactNode, useEffect } from 'react';
import { AnimatedDiv } from '@/components/common/AnimatedDiv';
import { ChangeLabel } from '@/components/metrics/ChangeLabel';
import { formatNumber } from '@/lib/format';
import { StatTile } from './StatTile';

export interface MetricCardProps {
  value: number;
  previousValue?: number;
  change?: number;
  label?: string;
  tooltip?: ReactNode;
  reverseColors?: boolean;
  formatValue?: (n: any) => string;
  showLabel?: boolean;
  showChange?: boolean;
}

export const MetricCard = ({
  value = 0,
  change = 0,
  label,
  tooltip,
  reverseColors = false,
  formatValue = formatNumber,
  showLabel = true,
  showChange = false,
}: MetricCardProps) => {
  const diff = value - change;
  const pct = diff !== 0 ? ((value - diff) / diff) * 100 : value !== 0 ? 100 : 0;
  const x = Number(value) || 0;
  const percent = Math.round(Math.abs(pct)) || 0;
  const xSpring = useSpring(0, { stiffness: 170, damping: 26 });
  const valueText = useTransform(xSpring, n => formatValue(n));

  useEffect(() => {
    xSpring.set(x);
  }, [x, xSpring]);

  return (
    <StatTile
      label={
        showLabel &&
        (tooltip ? (
          <TooltipTrigger delay={0}>
            <span>{label}</span>
            <Tooltip placement="top">{tooltip}</Tooltip>
          </TooltipTrigger>
        ) : (
          label
        ))
      }
      value={<AnimatedDiv title={value?.toString()}>{valueText}</AnimatedDiv>}
      mark={
        showChange && (
          <ChangeLabel
            value={percent && change}
            title={formatValue(change)}
            reverseColors={reverseColors}
          >
            {percent}%
          </ChangeLabel>
        )
      }
    />
  );
};
