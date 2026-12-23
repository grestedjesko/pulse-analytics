import { Column, Row, SearchField } from '@umami/react-zen';
import { useMemo, useState } from 'react';
import { List, type RowComponentProps } from 'react-window';
import { SessionModal } from '@/app/(main)/websites/[websiteId]/sessions/SessionModal';
import { Empty } from '@/components/common/Empty';
import Link from '@/components/common/Link';
import panel from '@/components/common/Panel.module.css';
import { useExperimentText } from '@/components/experiments/hooks';
import { useMessages, useMobile, useNavigation, useTimezone, useWebsite } from '@/components/hooks';
import { useFormat } from '@/components/hooks/useFormat';
import { FilterButtons } from '@/components/input/FilterButtons';
import styles from './RealtimeLog.module.css';

const TYPE_ALL = 'all';
const TYPE_PAGEVIEW = 'pageview';
const TYPE_SESSION = 'session';
const TYPE_EVENT = 'event';
const MAX_LIST_HEIGHT = 500;
const ROW_HEIGHT = 44;

export function RealtimeLog({ data }: { data: any }) {
  const website = useWebsite();
  const [search, setSearch] = useState('');
  const { t, labels, messages } = useMessages();
  const { formatValue } = useFormat();
  const text = useExperimentText();
  const { formatTimezoneDate } = useTimezone();
  const [filter, setFilter] = useState(TYPE_ALL);
  const { updateParams } = useNavigation();
  const { isPhone } = useMobile();

  const buttons = [
    {
      label: t(labels.all),
      id: TYPE_ALL,
    },
    {
      label: t(labels.views),
      id: TYPE_PAGEVIEW,
    },
    {
      label: t(labels.visitors),
      id: TYPE_SESSION,
    },
    {
      label: t(labels.events),
      id: TYPE_EVENT,
    },
  ];

  const getTime = ({ createdAt, firstAt }) => formatTimezoneDate(firstAt || createdAt, 'pp');

  const kinds = {
    [TYPE_PAGEVIEW]: t(labels.view),
    [TYPE_SESSION]: t(labels.session),
    [TYPE_EVENT]: t(labels.event),
  };

  const getDetail = (log: {
    __type: string;
    eventName: string;
    urlPath: string;
    device: string;
  }) => {
    const { __type, eventName, urlPath, device } = log;

    if (__type === TYPE_EVENT) {
      return t.rich(messages.eventLog, {
        event: eventName || t(labels.unknown),
        url: urlPath,
        b: chunks => <b>{chunks}</b>,
        a: chunks => <b>{chunks}</b>,
      });
    }

    if (__type === TYPE_PAGEVIEW) {
      return <b>{urlPath}</b>;
    }

    if (__type === TYPE_SESSION) {
      return t(labels[device] || labels.unknown);
    }
  };

  const TableRow = ({ index, style, logs }: RowComponentProps<{ logs: any[] }>) => {
    const row = logs[index];
    return (
      <Link href={updateParams({ session: row.sessionId })} className={styles.row} style={style}>
        <span className={styles.muted}>{getTime(row)}</span>
        <span className={`${styles.muted} ${styles.kind}`}>{kinds[row.__type]}</span>
        <span className={styles.detail}>{getDetail(row)}</span>
      </Link>
    );
  };

  const logs = useMemo(() => {
    if (!data) {
      return [];
    }

    let logs = data.events;

    if (search) {
      logs = logs.filter(({ eventName, urlPath, device }) => {
        return [eventName, urlPath, formatValue(device, 'device')]
          .filter(n => n)
          .map(n => n.toLowerCase())
          .join('')
          .includes(search.toLowerCase());
      });
    }

    if (filter !== TYPE_ALL) {
      return logs.filter(({ __type }) => __type === filter);
    }

    return logs;
  }, [data, filter, formatValue, search]);

  const listHeight = Math.min(logs.length * ROW_HEIGHT, MAX_LIST_HEIGHT);

  return (
    <Column gap="3">
      <h2 className={panel.title}>{text.liveEvents}</h2>
      {isPhone ? (
        <>
          <Row marginBottom="1">
            <SearchField
              value={search}
              onSearch={setSearch}
              placeholder={t(labels.search)}
              className="w-full max-w-md"
            />
          </Row>
          <Row>
            <FilterButtons items={buttons} value={filter} onChange={setFilter} />
          </Row>
        </>
      ) : (
        <Row alignItems="center" justifyContent="space-between" gap="4">
          <SearchField
            value={search}
            onSearch={setSearch}
            placeholder={t(labels.search)}
            className="w-full max-w-md"
          />
          <FilterButtons items={buttons} value={filter} onChange={setFilter} />
        </Row>
      )}

      <Column gap="3">
        {logs.length === 0 && (
          <Empty message={data.events.length ? undefined : text.noLiveEvents} />
        )}
        {logs.length > 0 && (
          <List
            rowComponent={TableRow}
            rowCount={logs.length}
            rowHeight={ROW_HEIGHT}
            rowProps={{ logs }}
            defaultHeight={listHeight}
            style={{ width: '100%', height: listHeight }}
          />
        )}
      </Column>
      <SessionModal websiteId={website.id} />
    </Column>
  );
}
