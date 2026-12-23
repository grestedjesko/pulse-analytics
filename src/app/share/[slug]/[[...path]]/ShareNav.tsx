import { Row, ThemeButton } from '@umami/react-zen';
import styles from '@/app/(main)/Shell.module.css';
import { NavMenu } from '@/components/common/NavMenu';
import { useMessages, useNavigation, useShare } from '@/components/hooks';
import { LanguageButton } from '@/components/input/LanguageButton';
import { PreferencesButton } from '@/components/input/PreferencesButton';
import { allowShareFilter, excludeShareFilterParam, getShareTheme } from '@/lib/share';
import { buildPath } from '@/lib/url';
import { ShareBranding } from './ShareBranding';

export function ShareNav({ onItemClick }: { onItemClick?: () => void }) {
  const share = useShare();
  const { t, labels } = useMessages();
  const { pathname, query } = useNavigation();
  const { slug, parameters } = share;
  const allowFilter = allowShareFilter(parameters);
  const shareTheme = getShareTheme(parameters);

  const renderPath = (path: string) =>
    buildPath(`/share/${slug}${path}`, {
      ...Object.fromEntries(
        Object.entries(query).filter(([key]) => {
          return allowFilter || !excludeShareFilterParam(key);
        }),
      ),
      event: undefined,
      compare: undefined,
      theme: undefined,
      view: undefined,
      unit: undefined,
      excludeBounce: undefined,
    });

  const allItems = [
    {
      section: 'traffic',
      label: t(labels.traffic),
      items: [
        { id: 'overview', label: t(labels.overview), path: renderPath('') },
        { id: 'events', label: t(labels.events), path: renderPath('/events') },
        {
          id: 'sessions',
          label: t(labels.sessions),
          path: renderPath('/sessions'),
        },
        {
          id: 'realtime',
          label: t(labels.realtime),
          path: renderPath('/realtime'),
        },
      ],
    },
    {
      section: 'behavior',
      label: t(labels.behavior),
      items: [
        { id: 'funnels', label: t(labels.funnels), path: renderPath('/funnels') },
        {
          id: 'retention',
          label: t(labels.retention),
          path: renderPath('/retention'),
        },
      ],
    },
    {
      section: 'growth',
      label: t(labels.growth),
      items: [{ id: 'revenue', label: t(labels.revenue), path: renderPath('/revenue') }],
    },
  ];

  // Filter items based on parameters
  const items = allItems
    .map(section => ({
      label: section.label,
      items: section.items.filter(item => parameters[item.id] === true),
    }))
    .filter(section => section.items.length > 0);

  const selectedKey = items
    .flatMap(e => e.items)
    .find(({ path }) => path && pathname.endsWith(path.split('?')[0]))?.id;

  return (
    <div className={onItemClick ? styles.sheet : styles.side}>
      <ShareBranding />
      <div className={styles.scroll}>
        <NavMenu items={items} selectedKey={selectedKey} onItemClick={onItemClick} />
      </div>
      <Row>
        {!shareTheme && <ThemeButton />}
        <LanguageButton />
        <PreferencesButton />
      </Row>
    </div>
  );
}
