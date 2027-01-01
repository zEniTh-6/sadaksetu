import { Message } from "@/components/Message";
import { exportAuditLog, type AuditFilter } from "@/lib/auditLog";
import { messages } from "@/messages";
import { ActionDialog } from "../ActionDialog";

const { auditLog } = messages;

interface Props {
  filter: AuditFilter;
  total: number;
  onClose: () => void;
}

export function ExportDialog({ filter, total, onClose }: Props) {
  const texts = auditLog.export;
  return (
    <ActionDialog<Blob>
      title={texts.title(auditLog.entries(total))}
      note={texts.note}
      submitLabel={texts.submit}
      doneMessage=""
      onSubmit={() => exportAuditLog(filter)}
      onDone={(file) => saveFile(file, "audit-log.csv")}
      onClose={onClose}
    >
      {() => (
        <Message
          kind="info"
          title={texts.warning}
          message={texts.warningNote}
        />
      )}
    </ActionDialog>
  );
}

function saveFile(file: Blob, name: string): void {
  const link = document.createElement("a");
  link.href = URL.createObjectURL(file);
  link.download = name;
  link.click();
  // The browser still reads the address right after the click.
  setTimeout(() => URL.revokeObjectURL(link.href), 1000);
}
