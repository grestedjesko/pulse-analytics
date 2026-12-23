import type { ReactNode } from 'react';
import Link from './Link';
import { PageTitle } from './PageTitle';

export function PageHeader({
  title,
  description,
  label,
  titleHref,
  children,
}: {
  title: string;
  description?: string;
  label?: ReactNode;
  icon?: ReactNode;
  showBorder?: boolean;
  titleHref?: string;
  allowEdit?: boolean;
  className?: string;
  children?: ReactNode;
}) {
  return (
    <>
      {label}
      <PageTitle
        title={titleHref ? <Link href={titleHref}>{title}</Link> : title}
        description={description}
      >
        {children}
      </PageTitle>
    </>
  );
}
