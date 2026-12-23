import {
  Button,
  Column,
  Menu,
  MenuItem,
  MenuSeparator,
  MenuTrigger,
  Popover,
  SubmenuTrigger,
  Text,
  useTheme,
} from '@umami/react-zen';
import { useRouter } from 'next/navigation';
import { useExperimentText } from '@/components/experiments/hooks';
import { useConfig, useLocale, useLoginQuery, useMessages, useMobile } from '@/components/hooks';
import { DOCS_URL } from '@/lib/constants';
import { languages } from '@/lib/lang';

export interface UserButtonProps {
  onClose?: () => void;
}

export function UserButton({ onClose }: UserButtonProps) {
  const { user } = useLoginQuery();
  const { cloudMode } = useConfig();
  const { t, labels } = useMessages();
  const text = useExperimentText();
  const { locale, saveLocale } = useLocale();
  const { theme, setTheme } = useTheme();
  const { isMobile } = useMobile();
  const router = useRouter();

  const getUrl = (url: string) => {
    return cloudMode ? `${process.env.cloudUrl}${url}` : url;
  };

  const handleNavigate = (url: string, target?: string) => {
    onClose?.();

    if (target) {
      window.open(url, target);
    } else if (url.startsWith('http')) {
      window.location.href = url;
    } else {
      router.push(url);
    }
  };

  const handleSelectLocale = (key: string) => {
    saveLocale(key);
    onClose?.();
  };

  const handleSelectTheme = (key: 'light' | 'dark') => {
    setTheme(key);
    onClose?.();
  };

  const languageItems = Object.keys(languages).map(key => ({
    value: key,
    label: languages[key].label,
  }));

  const items = [
    cloudMode && {
      id: 'docs',
      label: t(labels.documentation),
      path: DOCS_URL,
      target: '_blank',
    },
    cloudMode && {
      id: 'support',
      label: t(labels.support),
      path: getUrl('/settings/support'),
    },
    !cloudMode &&
      user.isAdmin && {
        id: 'admin',
        label: t(labels.admin),
        path: '/admin',
      },
    {
      id: 'separator',
      separator: true,
    },
    {
      id: 'logout',
      label: t(labels.logout),
      path: getUrl('/logout'),
    },
  ].filter(Boolean);

  const trigger = (
    <Button
      variant="quiet"
      style={{ width: '100%', height: 40, justifyContent: 'flex-start', paddingInline: 12 }}
    >
      <Text size="base" truncate>
        {user.username}
      </Text>
    </Button>
  );

  const menu = (
    <MenuTrigger>
      {trigger}
      <Popover side="top" align="start">
        <Column minWidth="200px">
          <Menu>
            <MenuItem id="settings" onAction={() => handleNavigate(getUrl('/settings'))}>
              <Text>{t(labels.settings)}</Text>
            </MenuItem>
            <SubmenuTrigger>
              <MenuItem id="language" showSubMenuIcon>
                <Text>{t(labels.language)}</Text>
              </MenuItem>
              <Popover
                side={isMobile ? 'bottom' : 'right'}
                align={isMobile ? 'start' : 'end'}
                isNonModal
              >
                <Menu
                  selectionMode="single"
                  selectedKeys={new Set([locale])}
                  style={{ maxHeight: 300, overflow: 'auto' }}
                >
                  {languageItems.map(({ value, label }) => (
                    <MenuItem key={value} id={value} onAction={() => handleSelectLocale(value)}>
                      <Text weight={value === locale ? 'bold' : undefined}>{label}</Text>
                    </MenuItem>
                  ))}
                </Menu>
              </Popover>
            </SubmenuTrigger>
            <SubmenuTrigger>
              <MenuItem id="theme" showSubMenuIcon>
                <Text>{t(labels.theme)}</Text>
              </MenuItem>
              <Popover
                side={isMobile ? 'bottom' : 'right'}
                align={isMobile ? 'start' : 'end'}
                isNonModal
              >
                <Menu selectionMode="single" selectedKeys={new Set([theme])}>
                  <MenuItem id="light" onAction={() => handleSelectTheme('light')}>
                    <Text weight={theme === 'light' ? 'bold' : undefined}>{text.themeLight}</Text>
                  </MenuItem>
                  <MenuItem id="dark" onAction={() => handleSelectTheme('dark')}>
                    <Text weight={theme === 'dark' ? 'bold' : undefined}>{text.themeDark}</Text>
                  </MenuItem>
                </Menu>
              </Popover>
            </SubmenuTrigger>
            {items.map(({ id, path, label, separator, target }: any) => {
              if (separator) {
                return <MenuSeparator key={id} />;
              }

              return (
                <MenuItem key={id} id={id} onAction={() => handleNavigate(path, target)}>
                  <Text>{label}</Text>
                </MenuItem>
              );
            })}
          </Menu>
        </Column>
      </Popover>
    </MenuTrigger>
  );

  return <div style={{ width: '100%' }}>{menu}</div>;
}
