import { Column, Row } from '@umami/react-zen';
import type { ReactNode } from 'react';
import { PageTitle } from '@/components/common/PageTitle';
import { useShare } from '@/components/hooks';
import { ExportButton } from '@/components/input/ExportButton';
import { FilterBar } from '@/components/input/FilterBar';
import { MonthFilter } from '@/components/input/MonthFilter';
import { WebsiteDateFilter } from '@/components/input/WebsiteDateFilter';
import { WebsiteFilterButton } from '@/components/input/WebsiteFilterButton';
import { allowShareFilter } from '@/lib/share';

export function WebsiteControls({
  websiteId,
  title,
  actions,
  allowFilter = true,
  allowDateFilter = true,
  allowMonthFilter,
  allowDownload = false,
  allowCompare = false,
}: {
  websiteId?: string;
  // The page's heading; the controls sit next to it. Shared pages have the
  // project name there instead.
  title?: string;
  actions?: ReactNode;
  allowFilter?: boolean;
  allowDateFilter?: boolean;
  allowMonthFilter?: boolean;
  allowDownload?: boolean;
  allowCompare?: boolean;
}) {
  const share = useShare();
  const showFilter = allowFilter && allowShareFilter(share?.parameters);

  const controls = (
    <>
      {showFilter && <WebsiteFilterButton websiteId={websiteId} />}
      {allowDateFilter && <WebsiteDateFilter websiteId={websiteId} allowCompare={allowCompare} />}
      {allowDownload && <ExportButton websiteId={websiteId} />}
      {allowMonthFilter && <MonthFilter />}
      {actions}
    </>
  );

  return (
    <Column gap>
      {title && !share ? (
        <PageTitle title={title}>{controls}</PageTitle>
      ) : (
        <Row alignItems="center" justifyContent="flex-end" gap="2" wrap="wrap">
          {controls}
        </Row>
      )}
      {showFilter && <FilterBar websiteId={websiteId} />}
    </Column>
  );
}
