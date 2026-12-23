import {
  Button,
  DataColumn,
  DataTable,
  type DataTableProps,
  Dialog,
  DialogTrigger,
  Icon,
  Popover,
  Row,
  Text,
} from '@umami/react-zen';
import { DateDistance } from '@/components/common/DateDistance';
import { IconLabel } from '@/components/common/IconLabel';
import Link from '@/components/common/Link';
import { SessionId } from '@/components/common/SessionId';
import { TypeIcon } from '@/components/common/TypeIcon';
import { useFormat, useMessages, useNavigation } from '@/components/hooks';
import { Eye, FileText } from '@/components/icons';
import { EventData } from '@/components/metrics/EventData';
import { Lightning } from '@/components/svg';

export function EventsTable(props: DataTableProps) {
  const { t, labels } = useMessages();
  const { updateParams } = useNavigation();
  const { formatValue } = useFormat();

  return (
    <DataTable {...props}>
      <DataColumn id="event" label={t(labels.event)} width="2fr">
        {(row: any) => {
          return (
            <Row alignItems="center" gap="2" wrap="nowrap" style={{ minWidth: 0 }}>
              <Row style={{ flexShrink: 0 }}>
                <IconLabel
                  icon={row.eventName ? <Lightning /> : <Eye />}
                  label={t(row.eventName ? labels.triggeredEvent : labels.viewedPage)}
                  labelProps={{ wrap: 'nowrap' }}
                />
              </Row>
              <Row alignItems="center" gap wrap="nowrap" style={{ minWidth: 0 }}>
                <Text
                  weight="bold"
                  style={{ maxWidth: '300px' }}
                  title={row.eventName || row.urlPath}
                  truncate
                >
                  {row.eventName || row.urlPath}
                </Text>
                {row.hasData > 0 && <PropertiesButton websiteId={row.websiteId} eventId={row.id} />}
              </Row>
            </Row>
          );
        }}
      </DataColumn>
      <DataColumn id="session" label={t(labels.session)} width="110px">
        {(row: any) => {
          return (
            <Link href={updateParams({ session: row.sessionId })}>
              <SessionId id={row.sessionId} />
            </Link>
          );
        }}
      </DataColumn>
      <DataColumn id="device" label={t(labels.device)} width="140px">
        {(row: any) => (
          <TypeIcon type="device" value={row.device}>
            {formatValue(row.device, 'device')}
          </TypeIcon>
        )}
      </DataColumn>
      <DataColumn id="created" width="140px" label={t(labels.created)}>
        {(row: any) => <DateDistance date={new Date(row.createdAt)} />}
      </DataColumn>
    </DataTable>
  );
}

const PropertiesButton = props => {
  return (
    <DialogTrigger>
      <Button variant="quiet">
        <Row alignItems="center" gap>
          <Icon>
            <FileText />
          </Icon>
        </Row>
      </Button>
      <Popover side="right" sideOffset={8}>
        <Dialog>
          <EventData {...props} />
        </Dialog>
      </Popover>
    </DialogTrigger>
  );
};
