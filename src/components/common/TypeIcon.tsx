import type { ReactNode } from 'react';

export function TypeIcon({
  type,
  value,
  children,
}: {
  type: 'browser' | 'country' | 'device' | 'os';
  value: string;
  children?: ReactNode;
}) {
  // The name says it all; the picture is only for places without one.
  if (children) {
    return children;
  }

  const iconValue = type === 'browser' && value === 'browser' ? 'unknown' : value;

  return (
    <img
      src={`${process.env.basePath || ''}/images/${type}/${
        iconValue?.replaceAll(' ', '-').toLowerCase() || 'unknown'
      }.png`}
      onError={e => {
        e.currentTarget.src = `${process.env.basePath || ''}/images/${type}/unknown.png`;
      }}
      alt={value}
      width={type === 'country' ? undefined : 16}
      height={type === 'country' ? undefined : 16}
    />
  );
}
