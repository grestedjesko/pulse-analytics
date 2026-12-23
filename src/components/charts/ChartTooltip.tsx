import { Column, FloatingTooltip, Row, StatusLight, Text } from '@umami/react-zen';
import type { ReactNode } from 'react';

export function ChartTooltip({
  title,
  color,
  value,
}: {
  title?: string;
  color?: string;
  value?: ReactNode;
}) {
  return (
    <FloatingTooltip>
      <Column
        gap="3"
        padding="4"
        borderRadius="md"
        style={{
          backgroundColor: 'var(--zen-surface-overlay)',
          borderRadius: 14,
          boxShadow: 'var(--float-shadow)',
          gap: 6,
          padding: '12px 14px',
        }}
      >
        {title && (
          <Text size="sm" color="muted">
            {title}
          </Text>
        )}
        <Row alignItems="center">
          <StatusLight color={color}>
            <Text size="sm">{value}</Text>
          </StatusLight>
        </Row>
      </Column>
    </FloatingTooltip>
  );
}
