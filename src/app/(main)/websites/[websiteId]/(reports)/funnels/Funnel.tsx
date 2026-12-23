import { Column } from '@umami/react-zen';
import { LoadingPanel } from '@/components/common/LoadingPanel';
import panel from '@/components/common/Panel.module.css';
import { useFunnelQuery, useMessages, useNavigation, useOperatorLabels } from '@/components/hooks';
import { SavedDefinitionEditButton } from '@/components/input/SavedDefinitionEditButton';
import { ChangeLabel } from '@/components/metrics/ChangeLabel';
import { formatLongNumber } from '@/lib/format';
import type { FunnelResult } from '@/queries/sql/funnels/getFunnel';
import styles from './Funnel.module.css';
import { FunnelEditForm } from './FunnelEditForm';

interface FunnelProps {
  id: string;
  name: string;
  type: string;
  parameters: Record<string, any>;
  websiteId: string;
  allowEdit?: boolean;
}

export function Funnel({ id, name, type, parameters, websiteId, allowEdit = true }: FunnelProps) {
  const { t, labels } = useMessages();
  const { pathname } = useNavigation();
  const isSharePage = pathname.includes('/share/');
  const { data, error, isLoading } = useFunnelQuery({
    websiteId,
    id,
    ...parameters,
  });

  const operatorLabels = useOperatorLabels();

  return (
    <Column gap="6">
      <div className={styles.head}>
        <h2 className={panel.title}>{name}</h2>
        {allowEdit && !isSharePage && (
          <SavedDefinitionEditButton
            websiteId={websiteId}
            id={id}
            name={name}
            type={type}
            title={t(labels.funnel)}
            width="700px"
            height="600px"
          >
            {({ close }) => <FunnelEditForm id={id} websiteId={websiteId} onClose={close} />}
          </SavedDefinitionEditButton>
        )}
      </div>
      <LoadingPanel data={data} isLoading={isLoading} error={error}>
        <div className={styles.steps}>
          {data?.map(
            (
              { type, value, filters, visitors, dropped, dropoff, remaining }: FunnelResult,
              index,
            ) => (
              <div key={index} className={styles.step}>
                <div>
                  <div className={styles.name}>{value}</div>
                  <div className={styles.muted}>
                    {t(type === 'path' ? labels.viewedPage : labels.triggeredEvent)}
                  </div>
                  {filters?.map((filter, i) => (
                    <div key={i} className={styles.muted}>
                      {`${filter.property} ${(operatorLabels[filter.operator] ?? filter.operator).toLowerCase()} ${filter.value}`}
                    </div>
                  ))}
                </div>
                <div className={styles.bar}>
                  <div className={styles.track}>
                    {visitors > 0 && (
                      <div className={styles.fill} style={{ width: `${remaining * 100}%` }} />
                    )}
                  </div>
                  <div className={styles.under}>
                    <span title={visitors.toString()}>
                      {`${formatLongNumber(visitors)} ${t(labels.visitors).toLowerCase()}`}
                    </span>
                    {index > 0 && dropped > 0 && (
                      <ChangeLabel value={-dropped} title={`${-Math.round(dropoff * 100)}%`}>
                        {`${formatLongNumber(dropped)} (${Math.round(dropoff * 100)}%)`}
                      </ChangeLabel>
                    )}
                  </div>
                </div>
                <div className={styles.share}>{Math.round(remaining * 100)}%</div>
              </div>
            ),
          )}
        </div>
      </LoadingPanel>
    </Column>
  );
}
