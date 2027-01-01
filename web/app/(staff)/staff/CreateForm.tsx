import { useState } from "react";
import { SelectField } from "@/components/SelectField";
import { createStaffAccount, type StaffRole } from "@/lib/staff";
import { messages } from "@/messages";
import { AccountFields, isAccountGood, NO_ACCOUNT } from "../AccountFields";
import { ActionDialog } from "../ActionDialog";

const { create, roles } = messages.staff;

export interface StaffFormProps {
  onDone: (result: unknown, message: string) => void;
  onClose: () => void;
}

export function CreateForm(props: StaffFormProps) {
  const [role, setRole] = useState<StaffRole | "">("");
  const [account, setAccount] = useState(NO_ACCOUNT);
  const [isChecked, setIsChecked] = useState(false);

  function submit() {
    setIsChecked(true);
    return role && isAccountGood(account)
      ? createStaffAccount({ role, ...account })
      : null;
  }

  return (
    <ActionDialog<unknown>
      {...props}
      title={create.title}
      note={create.note}
      submitLabel={create.submit}
      doneMessage={create.done}
      onSubmit={submit}
    >
      {(busy) => (
        <>
          <SelectField
            label={create.role}
            placeholder={create.chooseRole}
            options={roles}
            value={role}
            onChange={setRole}
            error={isChecked && !role ? create.chooseRole : undefined}
            disabled={busy}
          />
          <AccountFields
            labels={create}
            value={account}
            onChange={setAccount}
            isChecked={isChecked}
            disabled={busy}
          />
        </>
      )}
    </ActionDialog>
  );
}
