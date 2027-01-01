import { useState } from "react";
import { createContractor } from "@/lib/contractors";
import { messages } from "@/messages";
import { AccountFields, isAccountGood, NO_ACCOUNT } from "../AccountFields";
import { ActionDialog } from "../ActionDialog";
import { CompanyFields, isCompanyGood } from "./CompanyFields";

const { create } = messages.contractors;

interface Props {
  onDone: (result: unknown, message: string) => void;
  onClose: () => void;
}

export function CreateForm(props: Props) {
  const [company, setCompany] = useState({ companyName: "", contactPhone: "" });
  const [account, setAccount] = useState(NO_ACCOUNT);
  const [isChecked, setIsChecked] = useState(false);

  function submit() {
    setIsChecked(true);
    return isCompanyGood(company) && isAccountGood(account)
      ? createContractor({
          companyName: company.companyName,
          contactPhone: company.contactPhone || undefined,
          ...account,
        })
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
          <CompanyFields
            value={company}
            onChange={setCompany}
            isChecked={isChecked}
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
