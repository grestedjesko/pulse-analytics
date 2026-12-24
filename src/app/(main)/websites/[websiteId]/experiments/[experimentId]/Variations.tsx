import { Panel } from '@/components/common/Panel';
import { variationColor } from '@/components/experiments/colors';
import { useExperimentText } from '@/components/experiments/hooks';
import { formatFlagValue, toShares } from '@/lib/experiments/values';
import type { ExperimentRecord } from '../ExperimentEditForm';
import styles from './ExperimentResults.module.css';

// What each variation serves and how the traffic is shared between them.
export function Variations({ experiment }: { experiment: ExperimentRecord }) {
  const text = useExperimentText();
  const shares = toShares(experiment.variations.map(v => v.weight));

  return (
    <Panel>
      <div className={styles.tableWrap}>
        <table className={styles.table}>
          <thead>
            <tr>
              <th>{text.variation}</th>
              <th>{text.key}</th>
              <th>{text.servedValue}</th>
              <th className={styles.number}>{text.trafficShare}</th>
            </tr>
          </thead>
          <tbody>
            {experiment.variations.map((variation, index) => (
              <tr key={variation.key}>
                <td>
                  <span className={styles.name}>
                    <span className={styles.swatch} style={{ background: variationColor(index) }} />
                    {variation.name || variation.key}
                    {experiment.winner === variation.key && (
                      <span className={styles.muted}>{text.rolledOut}</span>
                    )}
                  </span>
                </td>
                <td className={styles.muted}>{variation.key}</td>
                <td>{formatFlagValue(variation.value)}</td>
                <td className={styles.number}>{shares[index]}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <div className={styles.muted}>
        {`${text.coverage}: ${Math.round(experiment.coverage * 100)}. ${text.coverageHint}`}
      </div>
    </Panel>
  );
}
