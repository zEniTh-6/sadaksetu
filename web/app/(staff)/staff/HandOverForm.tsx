import { useState } from "react";
import { Message } from "@/components/Message";
import { OptionList } from "@/components/OptionList";
import { handOverJobs, type StaffAccount } from "@/lib/staff";
import { messages } from "@/messages";
import { ActionDialog } from "../ActionDialog";
import { ReasonField } from "../ReasonField";
import type { StaffFormProps } from "./CreateForm";

const { assign, staff: texts } = messages;
const { handOver } = texts;

interface Props extends StaffFormProps {
  account: StaffAccount;
  staff: StaffAccount[];
}

export function HandOverForm({ account, staff, ...rest }: Props) {
  const [officerId, setOfficerId] = useState<number | null>(null);
  const [reason, setReason] = useState("");
  const [isChecked, setIsChecked] = useState(false);
  const officers = staff.filter(
    ({ id, role, isActive }) =>
      role === "OFFICER" && isActive && id !== account.id,
  );

  function submit() {
    setIsChecked(true);
    return officerId !== null && reason.trim()
      ? handOverJobs(account.id, officerId, reason)
      : null;
  }

  return (
    <ActionDialog<unknown>
      {...rest}
      title={handOver.title(account.openJobs, account.fullName)}
      note={handOver.note}
      submitLabel={handOver.submit}
      doneMessage={handOver.done}
      onSubmit={submit}
    >
      {(busy) => (
        <>
          {officers.length === 0 ? (
            <Message kind="info" title={handOver.noOfficers} />
          ) : (
            <OptionList
              label={handOver.officer}
              options={officers.map(({ id, fullName, openJobs }) => ({
                id,
                content: `${fullName}, ${assign.openJobs(openJobs)}`,
              }))}
              selected={officerId}
              onSelect={setOfficerId}
              error={
                isChecked && officerId === null
                  ? handOver.officerMissing
                  : undefined
              }
              disabled={busy}
            />
          )}
          <ReasonField
            label={texts.reason}
            hint={handOver.hint}
            value={reason}
            onChange={setReason}
            isChecked={isChecked}
            disabled={busy}
          />
        </>
      )}
    </ActionDialog>
  );
}
