import { Button, Dialog, DialogTrigger, Modal, useToast } from '@umami/react-zen';
import { useMessages, useModified } from '@/components/hooks';
import { UserAddForm } from './UserAddForm';

export function UserAddButton({ onSave }: { onSave?: () => void }) {
  const { t, labels, messages } = useMessages();
  const { toast } = useToast();
  const { touch } = useModified();

  const handleSave = () => {
    toast(t(messages.saved));
    touch('users');
    onSave?.();
  };

  return (
    <DialogTrigger>
      <Button variant="primary" data-test="button-create-user">
        {t(labels.createUser)}
      </Button>
      <Modal>
        <Dialog title={t(labels.createUser)} style={{ width: 400 }}>
          {({ close }) => <UserAddForm onSave={handleSave} onClose={close} />}
        </Dialog>
      </Modal>
    </DialogTrigger>
  );
}
