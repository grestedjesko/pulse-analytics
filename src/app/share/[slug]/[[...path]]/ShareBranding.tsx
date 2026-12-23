'use client';
import styles from '@/app/(main)/Shell.module.css';
import { useShare } from '@/components/hooks';

export function ShareBranding() {
  const share = useShare();
  const { domainName, displayName, logoUrl } = share?.whiteLabel ?? {};
  const name = displayName || 'Pulse';
  const brand = logoUrl ? <img src={logoUrl} alt={name} style={{ height: 32 }} /> : name;

  return domainName ? (
    <a href={domainName} target="_blank" rel="noopener" className={styles.brand}>
      {brand}
    </a>
  ) : (
    <div className={styles.brand}>{brand}</div>
  );
}
