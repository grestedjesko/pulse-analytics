import {
  Button,
  Column,
  type ColumnProps,
  Heading,
  Icon,
  Row,
  Text,
  Tooltip,
  TooltipTrigger,
} from '@umami/react-zen';
import { type ReactNode, useState } from 'react';
import { useMessages } from '@/components/hooks';
import { Maximize, X } from '@/components/icons';

export interface PanelProps extends ColumnProps {
  title?: string;
  description?: string;
  allowFullscreen?: boolean;
  toolbar?: ReactNode;
}

const fullscreenStyles = {
  position: 'fixed',
  width: '100vw',
  height: '100vh',
  top: 0,
  left: 0,
  borderRadius: 0,
  zIndex: 9999,
} as any;

export function Panel({
  title,
  description,
  allowFullscreen,
  toolbar,
  style,
  children,
  height,
  width,
  ...props
}: PanelProps) {
  const { t, labels } = useMessages();
  const [isFullscreen, setIsFullscreen] = useState(false);

  const handleFullscreen = () => {
    setIsFullscreen(!isFullscreen);
  };

  return (
    <Column
      paddingY="6"
      paddingX={{ base: '4', md: '6' }}
      backgroundColor="surface"
      position="relative"
      gap
      {...props}
      // No outline: the block stands out by its fill (plus a faint shadow in the
      // light theme, see global.css), with a softer corner.
      style={{
        borderRadius: 16,
        boxShadow: 'var(--panel-shadow)',
        ...style,
        ...(isFullscreen ? fullscreenStyles : { height, width }),
      }}
    >
      {title && <Heading>{title}</Heading>}
      {description && <Text color="muted">{description}</Text>}
      {(allowFullscreen || toolbar) && (
        <Row justifyContent="flex-end" alignItems="center" gap>
          {toolbar}
          {allowFullscreen &&
            (isFullscreen ? (
              <Button size="sm" variant="quiet" onPress={handleFullscreen}>
                <Icon>
                  <X />
                </Icon>
              </Button>
            ) : (
              <TooltipTrigger delay={0}>
                <Button size="sm" variant="quiet" onPress={handleFullscreen}>
                  <Icon>
                    <Maximize />
                  </Icon>
                </Button>
                <Tooltip>{t(labels.maximize)}</Tooltip>
              </TooltipTrigger>
            ))}
        </Row>
      )}
      {children}
    </Column>
  );
}
