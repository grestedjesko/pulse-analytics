import { useMessages } from './useMessages';

export type FieldGroup = 'url' | 'environment' | 'utm' | 'other';

export interface Field {
  name: string;
  filterLabel: string;
  label: string;
  group: FieldGroup;
}

export function useFields() {
  const { t, labels } = useMessages();

  const fields: Field[] = [
    {
      name: 'path',
      filterLabel: t(labels.path),
      label: t(labels.path),
      group: 'url',
    },
    {
      name: 'query',
      filterLabel: t(labels.query),
      label: t(labels.query),
      group: 'url',
    },
    {
      name: 'device',
      filterLabel: t(labels.device),
      label: t(labels.device),
      group: 'environment',
    },
    {
      name: 'utmSource',
      filterLabel: t(labels.source),
      label: t(labels.utmSource),
      group: 'utm',
    },
    {
      name: 'utmMedium',
      filterLabel: t(labels.medium),
      label: t(labels.utmMedium),
      group: 'utm',
    },
    {
      name: 'utmCampaign',
      filterLabel: t(labels.campaign),
      label: t(labels.utmCampaign),
      group: 'utm',
    },
    {
      name: 'utmContent',
      filterLabel: t(labels.content),
      label: t(labels.utmContent),
      group: 'utm',
    },
    {
      name: 'utmTerm',
      filterLabel: t(labels.term),
      label: t(labels.utmTerm),
      group: 'utm',
    },
    {
      name: 'distinctId',
      filterLabel: t(labels.distinctId),
      label: t(labels.distinctId),
      group: 'other',
    },
    {
      name: 'tag',
      filterLabel: t(labels.tag),
      label: t(labels.tag),
      group: 'other',
    },
    {
      name: 'event',
      filterLabel: t(labels.event),
      label: t(labels.event),
      group: 'other',
    },
  ];

  const groupLabels: { key: FieldGroup; label: string }[] = [
    { key: 'url', label: t(labels.url) },
    { key: 'environment', label: t(labels.environment) },
    { key: 'utm', label: t(labels.utm) },
    { key: 'other', label: t(labels.other) },
  ];

  return { fields, groupLabels };
}
