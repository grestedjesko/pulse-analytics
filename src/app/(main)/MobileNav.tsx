import { MobileMenuButton } from '@/components/input/MobileMenuButton';
import { UserButton } from '@/components/input/UserButton';
import { MainNav } from './MainNav';
import { ProjectSwitch } from './ProjectSwitch';
import styles from './Shell.module.css';

export function MobileNav() {
  return (
    <div className={styles.mobileBar}>
      <ProjectSwitch />
      <MobileMenuButton>
        {({ close }) => (
          <div className={styles.sheet}>
            <MainNav onItemClick={close} />
            <div className={styles.user}>
              <UserButton onClose={close} />
            </div>
          </div>
        )}
      </MobileMenuButton>
    </div>
  );
}
