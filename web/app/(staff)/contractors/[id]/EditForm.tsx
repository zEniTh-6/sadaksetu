import { useState } from "react";
import { changeContractor, type ContractorAccount } from "@/lib/contractors";
import { messages } from "@/messages";
import { ActionDialog } from "../../ActionDialog";
import { CompanyFields, isCompanyGood } from "../CompanyFields";

const { edit } = messages.contractors;

interface Props {
  contractor: ContractorAccount;
  onDone: (result: unknown, message: string) => void;
  onClose: () => void;
}

export function EditForm({ contractor, ...rest }: Props) {
  const [company, setCompany] = useState({
    companyName: contractor.companyName,
    contactPhone: contractor.contactPhone ?? "",
  });
  const [isChecked, setIsChecked] = useState(false);

  function submit() {
    setIsChecked(true);
    return isCompanyGood(company)
      ? changeContractor(contractor.id, {
          companyName: company.companyName,
          contactPhone: company.contactPhone || null,
        })
      : null;
  }

  return (
    <ActionDialog<unknown>
      {...rest}
      title={edit.title}
      note={edit.note}
      submitLabel={edit.submit}
      doneMessage={edit.done}
      onSubmit={submit}
    >
      {(busy) => (
        <CompanyFields
          value={company}
          onChange={setCompany}
          isChecked={isChecked}
          disabled={busy}
        />
      )}
    </ActionDialog>
  );
}
