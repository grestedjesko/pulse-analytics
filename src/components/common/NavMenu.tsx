import type { ReactNode } from 'react';
import Link from '@/components/common/Link';
import styles from './NavMenu.module.css';

export interface NavMenuItem {
  id: string;
  label: ReactNode;
  path: string;
}

export interface NavMenuSection {
  label?: ReactNode;
  items: NavMenuItem[];
}

export interface NavMenuProps {
  items: NavMenuSection[];
  selectedKey?: string;
  // A way out of this menu, shown above it.
  back?: { label: ReactNode; path: string };
  onItemClick?: () => void;
}

// Plain words, no icons: a dozen sections read faster as text.
export function NavMenu({ items = [], selectedKey, back, onItemClick }: NavMenuProps) {
  return (
    <nav className={styles.menu}>
      {back && (
        <Link href={back.path} className={`${styles.link} ${styles.back}`} onClick={onItemClick}>
          {back.label}
        </Link>
      )}
      {items.map((section, index) => (
        <div key={index} className={styles.section}>
          {section.label && <div className={styles.label}>{section.label}</div>}
          {section.items.map(({ id, label, path }) => (
            <Link
              key={id}
              href={path}
              className={`${styles.link} ${selectedKey === id ? styles.selected : ''}`}
              aria-current={selectedKey === id ? 'page' : undefined}
              onClick={onItemClick}
            >
              {label}
            </Link>
          ))}
        </div>
      ))}
    </nav>
  );
}
