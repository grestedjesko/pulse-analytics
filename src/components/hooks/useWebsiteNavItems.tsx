import { useExperimentText } from '@/components/experiments/hooks';
import { useMessages } from './useMessages';
import { useNavigation } from './useNavigation';

export function useWebsiteNavItems(websiteId: string) {
  const { t, labels } = useMessages();
  const text = useExperimentText();
  const { pathname, renderUrl } = useNavigation();
  const resetParams = {
    search: undefined,
    page: undefined,
  };

  const renderPath = (path: string) =>
    renderUrl(`/websites/${websiteId}${path}`, {
      ...resetParams,
      event: undefined,
      compare: undefined,
      view: undefined,
      metric: undefined,
      unit: undefined,
      excludeBounce: undefined,
    });

  // PIKME menu: each number lives in one place. Money and people come from the
  // PIKME database, events and funnels from Umami. The Umami pages PIKME does not
  // use are left out; next.config.ts redirects most of them.
  const items = [
    {
      label: text.navOverview,
      items: [
        { id: 'overview', label: text.summary, path: renderPath('') },
        {
          id: 'realtime',
          label: t(labels.realtime),
          path: renderPath('/realtime'),
        },
      ],
    },
    {
      label: text.navMoney,
      items: [
        { id: 'revenue', label: text.revenue, path: renderPath('/revenue') },
        {
          id: 'subscriptions',
          label: text.subscriptions,
          path: renderPath('/subscriptions'),
        },
      ],
    },
    {
      label: text.navPeople,
      items: [
        { id: 'users', label: text.users, path: renderPath('/users') },
        {
          id: 'retention',
          label: text.retention,
          path: renderPath('/retention'),
        },
        { id: 'sources', label: text.sources, path: renderPath('/sources') },
      ],
    },
    {
      label: text.navProduct,
      items: [
        {
          id: 'generations',
          label: text.generationsTitle,
          path: renderPath('/generations'),
        },
        { id: 'events', label: t(labels.events), path: renderPath('/events') },
        { id: 'funnel', label: t(labels.funnels), path: renderPath('/funnels') },
      ],
    },
    {
      label: text.experiments,
      items: [
        {
          id: 'experiments',
          label: text.abTests,
          path: renderPath('/experiments'),
        },
        { id: 'flags', label: text.flags, path: renderPath('/flags') },
      ],
    },
    {
      items: [{ id: 'settings', label: text.settings, path: renderPath('/settings') }],
    },
  ];

  // Nested pages (an experiment, say) keep their section lit; Summary is the
  // project root, so it must match exactly.
  const selectedKey = items
    .flatMap(e => e.items)
    .find(({ id, path }) => {
      const base = path.split('?')[0];

      return pathname === base || (id !== 'overview' && pathname.startsWith(`${base}/`));
    })?.id;

  return { items, selectedKey, renderPath };
}
