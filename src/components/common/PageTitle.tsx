import type { ReactNode } from 'react';
import styles from './PageTitle.module.css';

// The one heading of a page: its name, the number the page is about (if there
// is a single one), a line of context and the page's controls on the right.
export function PageTitle({
  title,
  figure,
  description,
  children,
}: {
  title: ReactNode;
  figure?: ReactNode;
  description?: ReactNode;
  children?: ReactNode;
}) {
  return (
    <header className={styles.bar}>
      <div className={styles.text}>
        <h1 className={styles.title}>
          <span className={figure == null ? undefined : styles.name}>{title}</span>
          {figure != null && <span className={styles.figure}>{figure}</span>}
        </h1>
        {description && <p className={styles.description}>{description}</p>}
      </div>
      {children && <div className={styles.actions}>{children}</div>}
    </header>
  );
}
