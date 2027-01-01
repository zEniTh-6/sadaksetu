import { useState } from "react";
import { Button } from "@/components/Button";
import { Detail } from "@/components/SidePanel";
import { publishPhoto, unpublishPhoto } from "@/lib/publication";
import { messages } from "@/messages";
import { ActionDialog } from "./ActionDialog";
import styles from "./PhotoPublishing.module.css";
import { ReasonField } from "./ReasonField";

const { publishing } = messages;

interface Props {
  issueId: number;
  photo: { id: number; isPublic?: boolean | null };
  // False on a closed report. Undoing is always possible.
  canPublish: boolean;
  onDone: (message: string) => void;
}

// Whether citizens may see a photo. Only an Officer gets this.
export function PhotoPublishing({ issueId, photo, canPublish, onDone }: Props) {
  // What the open dialog does, which stays the same while the page reloads.
  const [open, setOpen] = useState<"publish" | "undo">();
  const { isPublic } = photo;
  const close = () => setOpen(undefined);
  const form = { issueId, photoId: photo.id, onDone, onClose: close };
  return (
    <Detail label={publishing.label}>
      <div className={styles.state}>
        <p>
          {isPublic
            ? publishing.isPublic
            : isPublic === null
              ? publishing.never
              : publishing.isPrivate}
        </p>
        {isPublic ? (
          <Button
            label={publishing.undo.open}
            icon="visibilityOff"
            kind="secondary"
            onClick={() => setOpen("undo")}
          />
        ) : (
          isPublic === false &&
          canPublish && (
            <Button
              label={publishing.publish.open}
              icon="visibility"
              kind="secondary"
              onClick={() => setOpen("publish")}
            />
          )
        )}
      </div>
      {open === "publish" && <PublishForm {...form} />}
      {open === "undo" && <UnpublishForm {...form} />}
    </Detail>
  );
}

interface FormProps {
  issueId: number;
  photoId: number;
  onDone: (message: string) => void;
  onClose: () => void;
}

function PublishForm({ issueId, photoId, onDone, onClose }: FormProps) {
  const { publish } = publishing;
  return (
    <ActionDialog<void>
      title={publish.title}
      note={publish.note}
      submitLabel={publish.submit}
      doneMessage={publish.done}
      onDone={(_, message) => onDone(message)}
      onClose={onClose}
      onSubmit={() => publishPhoto(issueId, photoId)}
    />
  );
}

export function UnpublishForm({
  issueId,
  photoId,
  onDone,
  onClose,
}: FormProps) {
  const [reason, setReason] = useState("");
  const [isChecked, setChecked] = useState(false);
  const { undo } = publishing;
  return (
    <ActionDialog<void>
      title={undo.title}
      note={undo.note}
      submitLabel={undo.submit}
      doneMessage={undo.done}
      onDone={(_, message) => onDone(message)}
      onClose={onClose}
      onSubmit={() => {
        setChecked(true);
        return reason.trim()
          ? unpublishPhoto(issueId, photoId, reason.trim())
          : null;
      }}
    >
      {(busy) => (
        <ReasonField
          label={undo.reason}
          hint={undo.reasonHint}
          value={reason}
          onChange={setReason}
          isChecked={isChecked}
          disabled={busy}
        />
      )}
    </ActionDialog>
  );
}
