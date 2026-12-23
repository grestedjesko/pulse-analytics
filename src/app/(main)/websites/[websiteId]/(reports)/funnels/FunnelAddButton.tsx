import { useExperimentText } from '@/components/experiments/hooks';
import { DialogButton } from '@/components/input/DialogButton';
import { FunnelEditForm } from './FunnelEditForm';

export function FunnelAddButton({ websiteId }: { websiteId: string }) {
  const text = useExperimentText();

  return (
    <DialogButton
      variant="primary"
      label={text.newFunnel}
      title={text.newFunnel}
      width="700px"
      height="600px"
    >
      {({ close }) => <FunnelEditForm websiteId={websiteId} onClose={close} />}
    </DialogButton>
  );
}
