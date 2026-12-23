import { Text } from '@umami/react-zen';

// Enough of the id to tell sessions apart in a list.
export function SessionId({ id }: { id?: string }) {
  return <Text title={id}>{id?.slice(0, 8)}</Text>;
}
