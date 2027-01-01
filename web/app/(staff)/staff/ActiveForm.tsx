import { Message } from "@/components/Message";
import { setStaffActive, type StaffAccount } from "@/lib/staff";
import { messages } from "@/messages";
import { ActionDialog } from "../ActionDialog";
import type { StaffFormProps } from "./CreateForm";

const { staff } = messages;

interface Props extends StaffFormProps {
  account: StaffAccount;
  isLastOfficer: boolean;
}

// Deactivates an active account, or activates it again.
export function ActiveForm({ account, isLastOfficer, ...rest }: Props) {
  const { id, fullName, isActive, openJobs } = account;
  const texts = isActive ? staff.deactivate : staff.activate;
  return (
    <ActionDialog<unknown>
      {...rest}
      title={texts.title(fullName)}
      note={texts.note}
      submitLabel={texts.submit}
      danger={isActive}
      doneMessage={texts.done}
      onSubmit={() => setStaffActive(id, !isActive)}
    >
      {() => (
        <>
          {isLastOfficer && (
            <Message
              title={staff.deactivate.lastOfficer}
              message={staff.deactivate.lastOfficerNote}
            />
          )}
          {isActive && openJobs > 0 && (
            <Message
              title={staff.deactivate.hasJobs(openJobs)}
              message={staff.deactivate.hasJobsNote}
            />
          )}
        </>
      )}
    </ActionDialog>
  );
}
