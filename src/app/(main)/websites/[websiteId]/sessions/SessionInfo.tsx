import { Column, Grid, Icon, Label, Row } from '@umami/react-zen';
import type { ReactNode } from 'react';
import { DateDistance } from '@/components/common/DateDistance';
import { TypeIcon } from '@/components/common/TypeIcon';
import { useFormat, useMessages } from '@/components/hooks';
import { Calendar, KeyRound } from '@/components/icons';
import { Network } from '@/components/svg';

export function SessionInfo({ data }) {
  const { t, labels } = useMessages();
  const { formatValue } = useFormat();
  const distinctId =
    data?.distinctIds?.length > 1
      ? `${data.distinctIds.length} linked IDs`
      : data?.distinctId?.trim();
  const stitchedSessionCount = data?.stitchedSessionCount;

  return (
    <Grid columns="repeat(auto-fit, minmax(200px, 1fr))" gap>
      <Info label={t(labels.distinctId)} icon={<KeyRound />}>
        {distinctId ? <span style={{ overflowWrap: 'anywhere' }}>{distinctId}</span> : '—'}
      </Info>

      <Info label={t(labels.lastSeen)} icon={<Calendar />}>
        <DateDistance date={new Date(data.lastAt)} />
      </Info>

      <Info label={t(labels.firstSeen)} icon={<Calendar />}>
        <DateDistance date={new Date(data.firstAt)} />
      </Info>

      <Info label={t(labels.device)} icon={<TypeIcon type="device" value={data?.device} />}>
        {formatValue(data?.device, 'device')}
      </Info>

      {distinctId && stitchedSessionCount > 1 && (
        <Info label="Linked sessions" icon={<Network />}>
          {stitchedSessionCount}
        </Info>
      )}
    </Grid>
  );
}

const Info = ({
  label,
  icon,
  children,
}: {
  label: string;
  icon?: ReactNode;
  children: ReactNode;
}) => {
  return (
    <Column>
      <Label>{label}</Label>
      <Row alignItems="center" gap>
        {icon && <Icon>{icon}</Icon>}
        {children || '—'}
      </Row>
    </Column>
  );
};
