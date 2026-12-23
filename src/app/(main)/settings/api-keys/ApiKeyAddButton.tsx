import { Button, Dialog, DialogTrigger, Modal } from '@umami/react-zen';
import { useMessages, useModified } from '@/components/hooks';
import { ApiKeyAddForm } from './ApiKeyAddForm';

export function ApiKeyAddButton({ onSave }: { onSave?: () => void }) {
  const { t, labels } = useMessages();
  const { touch } = useModified();

  const handleSave = () => {
    touch('api-keys');
    onSave?.();
  };

  return (
    <DialogTrigger>
      <Button variant="primary">{t(labels.createApiKey)}</Button>
      <Modal>
        <Dialog title={t(labels.createApiKey)} style={{ width: 480 }}>
          {({ close }) => <ApiKeyAddForm onSave={handleSave} onClose={close} />}
        </Dialog>
      </Modal>
    </DialogTrigger>
  );
}
