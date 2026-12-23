import type { ReactNode } from 'react';
import styles from './ChangeLabel.module.css';

export function ChangeLabel({
  value,
  title,
  reverseColors,
  children,
}: {
  value: number;
  title?: string;
  reverseColors?: boolean;
  children?: ReactNode;
}) {
  const neutral = !value;
  const up = value > 0;
  const tone = neutral ? styles.same : up !== !!reverseColors ? styles.good : styles.bad;

  return (
    <span className={`${styles.change} ${tone}`} title={title}>
      {!neutral && <span aria-hidden>{up ? '↑' : '↓'}</span>}
      {children ?? value}
    </span>
  );
}
