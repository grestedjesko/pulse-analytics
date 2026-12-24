import { SearchField } from '@umami/react-zen';
import { useMemo, useState } from 'react';
import { SessionModal } from '@/app/(main)/websites/[websiteId]/sessions/SessionModal';
import { Empty } from '@/components/common/Empty';
import Link from '@/components/common/Link';
import panel from '@/components/common/Panel.module.css';
import { useExperimentText } from '@/components/experiments/hooks';
import { useLocale, useMessages, useNavigation, useTimezone, useWebsite } from '@/components/hooks';
import { useFormat } from '@/components/hooks/useFormat';
import { FilterButtons } from '@/components/input/FilterButtons';
import type { RealtimeData, RealtimeEvent } from '@/lib/types';
import styles from './RealtimeLog.module.css';

const ALL = 'all';

// The latest events, newest first: what happened, on which page, from what
// device. A row opens the visit it belongs to.
export function RealtimeLog({ data }: { data: RealtimeData }) {
  const website = useWebsite();
  const text = useExperimentText();
  const { t, labels } = useMessages();
  const { formatValue } = useFormat();
  const { locale } = useLocale();
  const { timezone } = useTimezone();
  const { updateParams } = useNavigation();
  const [search, setSearch] = useState('');
  const [filter, setFilter] = useState(ALL);
  const time = useMemo(
    () => new Intl.DateTimeFormat(locale, { timeStyle: 'medium', timeZone: timezone }),
    [locale, timezone],
  );

  const filters = [
    { id: ALL, label: t(labels.all) },
    { id: 'pageview', label: t(labels.views) },
    { id: 'event', label: t(labels.events) },
    { id: 'session', label: t(labels.visitors) },
  ];

  const titleOf = ({ __type, eventName, urlPath }: RealtimeEvent) =>
    __type === 'session' ? text.newVisitor : __type === 'event' ? eventName : urlPath;
  const needle = search.trim().toLowerCase();
  const rows = data.events.filter(
    row =>
      (filter === ALL || row.__type === filter) &&
      (!needle ||
        [titleOf(row), row.urlPath, formatValue(row.device, 'device')].some(value =>
          value?.toLowerCase().includes(needle),
        )),
  );

  return (
    <>
      <div className={styles.head}>
        <h2 className={panel.title}>{text.liveEvents}</h2>
        <SearchField value={search} onSearch={setSearch} placeholder={t(labels.search)} />
      </div>
      <FilterButtons items={filters} value={filter} onChange={setFilter} />
      {rows.length === 0 ? (
        <Empty message={data.events.length ? text.nothingFound : text.noLiveEvents} />
      ) : (
        <div className={styles.log}>
          {rows.map((row, index) => (
            <Link
              key={`${row.sessionId}:${row.createdAt}:${row.__type}:${index}`}
              href={updateParams({ session: row.sessionId })}
              scroll={false}
              className={styles.row}
            >
              <span className={styles.muted}>{time.format(new Date(row.createdAt))}</span>
              <span className={styles.title}>{titleOf(row)}</span>
              <span className={`${styles.muted} ${styles.path}`}>
                {row.__type === 'event' ? row.urlPath : ''}
              </span>
              <span className={`${styles.muted} ${styles.device}`}>
                {formatValue(row.device, 'device')}
              </span>
            </Link>
          ))}
        </div>
      )}
      <SessionModal websiteId={website.id} />
    </>
  );
}
