import { useEffect, useId, useRef, type ReactNode } from "react";
import { messages } from "@/messages";
import { Button } from "./Button";
import styles from "./Dialog.module.css";

interface Props {
  title: string;
  note?: string;
  submitLabel: string;
  danger?: boolean;
  // While this is true the dialog cannot be closed or sent again.
  busy: boolean;
  onSubmit: () => void;
  onClose: () => void;
  children: ReactNode;
}

// The browser keeps the keyboard focus inside a modal dialog and gives it back
// to the button that opened it.
export function Dialog({
  title,
  note,
  submitLabel,
  danger = false,
  busy,
  onSubmit,
  onClose,
  children,
}: Props) {
  const dialog = useRef<HTMLDialogElement>(null);
  const titleId = useId();

  useEffect(() => {
    const element = dialog.current;
    element?.showModal();
    return () => element?.close();
  }, []);

  return (
    <dialog
      ref={dialog}
      className={styles.dialog}
      aria-labelledby={titleId}
      onCancel={(event) => {
        event.preventDefault();
        if (!busy) {
          onClose();
        }
      }}
    >
      <form
        className={styles.form}
        noValidate
        onSubmit={(event) => {
          event.preventDefault();
          onSubmit();
        }}
      >
        <div>
          <h2 id={titleId} className={styles.title}>
            {title}
          </h2>
          {note && <p className={styles.note}>{note}</p>}
        </div>
        {children}
        <div className={styles.actions}>
          <Button
            label={messages.common.cancel}
            kind="secondary"
            disabled={busy}
            onClick={onClose}
          />
          <Button
            type="submit"
            label={submitLabel}
            kind={danger ? "danger" : "primary"}
            loading={busy}
          />
        </div>
      </form>
    </dialog>
  );
}
