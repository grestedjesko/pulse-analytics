import { useExperimentText } from '@/components/experiments/hooks';
import {
  ChartLine,
  Clock,
  Eye,
  Flag,
  FlaskConical,
  Repeat,
  Sparkles,
  Tag,
  User,
} from '@/components/icons';
import { Funnel, Lightning, Magnet, Money } from '@/components/svg';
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
      unit: undefined,
      excludeBounce: undefined,
    });

  // PIKME menu: four topics, each number in one place. Money and people come
  // from the PIKME database, events and funnels from Umami. Umami pages that
  // PIKME does not use (compare, breakdown, performance, sessions, journeys,
  // heatmaps, replays, segments, cohorts, UTM, attribution, active users) are
  // left out of the menu but still open by direct link.
  const items = [
    {
      label: text.navOverview,
      items: [
        { id: 'overview', label: text.summary, icon: <Eye />, path: renderPath('') },
        {
          id: 'realtime',
          label: t(labels.realtime),
          icon: <Clock />,
          path: renderPath('/realtime'),
        },
      ],
    },
    {
      label: text.navMoney,
      items: [
        { id: 'revenue', label: text.revenue, icon: <Money />, path: renderPath('/revenue') },
        {
          id: 'subscriptions',
          label: text.subscriptions,
          icon: <Repeat />,
          path: renderPath('/subscriptions'),
        },
      ],
    },
    {
      label: text.navPeople,
      items: [
        { id: 'users', label: text.users, icon: <User />, path: renderPath('/users') },
        {
          id: 'retention',
          label: text.retention,
          icon: <Magnet />,
          path: renderPath('/retention'),
        },
        { id: 'sources', label: text.sources, icon: <Tag />, path: renderPath('/sources') },
      ],
    },
    {
      label: text.navProduct,
      items: [
        {
          id: 'generations',
          label: text.generationsTitle,
          icon: <Sparkles />,
          path: renderPath('/generations'),
        },
        { id: 'traffic', label: text.traffic, icon: <ChartLine />, path: renderPath('/traffic') },
        { id: 'events', label: t(labels.events), icon: <Lightning />, path: renderPath('/events') },
        { id: 'funnel', label: t(labels.funnels), icon: <Funnel />, path: renderPath('/funnels') },
      ],
    },
    {
      label: text.experiments,
      items: [
        {
          id: 'experiments',
          label: text.abTests,
          icon: <FlaskConical />,
          path: renderPath('/experiments'),
        },
        { id: 'flags', label: text.flags, icon: <Flag />, path: renderPath('/flags') },
      ],
    },
  ];

  const selectedKey = items
    .flatMap(e => e.items)
    .find(({ path }) => path && pathname.endsWith(path.split('?')[0]))?.id;

  return { items, selectedKey, renderPath };
}
