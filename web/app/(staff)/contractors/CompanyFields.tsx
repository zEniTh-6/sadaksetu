import { TextField } from "@/components/TextField";
import { nameError, phoneError } from "@/lib/accountFields";
import { messages } from "@/messages";

const { contractors: texts } = messages;

export interface CompanyValues {
  companyName: string;
  contactPhone: string;
}

export function isCompanyGood(company: CompanyValues): boolean {
  const { companyName, contactPhone } = company;
  return !nameError(companyName) && !(contactPhone && phoneError(contactPhone));
}

interface Props {
  value: CompanyValues;
  onChange: (value: CompanyValues) => void;
  isChecked: boolean;
  disabled: boolean;
}

export function CompanyFields({ value, onChange, isChecked, disabled }: Props) {
  const { companyName, contactPhone } = value;
  return (
    <>
      <TextField
        label={texts.companyName}
        required
        maxLength={200}
        value={companyName}
        onChange={(name) => onChange({ ...value, companyName: name })}
        error={
          isChecked && nameError(companyName) ? texts.companyWrong : undefined
        }
        disabled={disabled}
      />
      <TextField
        label={texts.contactPhone}
        hint={texts.contactPhoneHint}
        type="tel"
        maxLength={10}
        value={contactPhone}
        onChange={(phone) => onChange({ ...value, contactPhone: phone })}
        error={isChecked && contactPhone ? phoneError(contactPhone) : undefined}
        disabled={disabled}
      />
    </>
  );
}
