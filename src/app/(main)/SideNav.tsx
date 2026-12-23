import { UserButton } from '@/components/input/UserButton';
import { MainNav } from './MainNav';
import { ProjectSwitch } from './ProjectSwitch';
import styles from './Shell.module.css';

export function SideNav() {
  return (
    <aside className={styles.side}>
      <ProjectSwitch />
      <div className={styles.scroll}>
        <MainNav />
      </div>
      <UserButton />
    </aside>
  );
}
