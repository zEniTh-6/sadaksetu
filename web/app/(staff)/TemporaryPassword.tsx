import { Message } from "@/components/Message";
import { messages } from "@/messages";
import { ActionDialog } from "./ActionDialog";

const { reset } = messages.staff;

export interface ShownPassword {
  name: string;
  password: string;
}

interface DialogProps {
  name: string;
  isAdmin?: boolean;
  onReset: () => Promise<string>;
  onDone: (shown: ShownPassword) => void;
  onClose: () => void;
}

export function ResetPasswordDialog({
  name,
  isAdmin = false,
  onReset,
  onDone,
  onClose,
}: DialogProps) {
  return (
    <ActionDialog<string>
      title={reset.title(name)}
      note={isAdmin ? `${reset.note} ${reset.adminNote}` : reset.note}
      submitLabel={reset.submit}
      doneMessage=""
      onSubmit={onReset}
      onDone={(password) => onDone({ name, password })}
      onClose={onClose}
    />
  );
}

export function TemporaryPassword({
  shown,
  onHide,
}: {
  shown: ShownPassword;
  onHide: () => void;
}) {
  return (
    <Message
      kind="info"
      icon="visibility"
      title={reset.done(shown.name, shown.password)}
      message={reset.doneNote}
      actionLabel={reset.hide}
      onAction={onHide}
    />
  );
}
