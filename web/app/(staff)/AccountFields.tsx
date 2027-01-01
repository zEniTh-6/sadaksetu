import { TextField } from "@/components/TextField";
import { nameError, passwordError, phoneError } from "@/lib/accountFields";
import { messages } from "@/messages";

export interface AccountValues {
  fullName: string;
  phone: string;
  password: string;
}

export const NO_ACCOUNT: AccountValues = {
  fullName: "",
  phone: "",
  password: "",
};

export function isAccountGood(account: AccountValues): boolean {
  return (
    !nameError(account.fullName) &&
    !phoneError(account.phone) &&
    !passwordError(account.password)
  );
}

interface Props {
  labels: { fullName: string; phone: string; password: string };
  value: AccountValues;
  onChange: (value: AccountValues) => void;
  isChecked: boolean;
  disabled: boolean;
}

export function AccountFields({
  labels,
  value,
  onChange,
  isChecked,
  disabled,
}: Props) {
  const check = (error: string | undefined) => (isChecked ? error : undefined);
  return (
    <>
      <TextField
        label={labels.fullName}
        required
        maxLength={100}
        value={value.fullName}
        onChange={(fullName) => onChange({ ...value, fullName })}
        error={check(nameError(value.fullName))}
        disabled={disabled}
      />
      <TextField
        label={labels.phone}
        type="tel"
        required
        maxLength={10}
        value={value.phone}
        onChange={(phone) => onChange({ ...value, phone })}
        error={check(phoneError(value.phone))}
        disabled={disabled}
      />
      <TextField
        label={labels.password}
        hint={messages.accountFields.passwordHint}
        required
        maxLength={72}
        value={value.password}
        onChange={(password) => onChange({ ...value, password })}
        error={check(passwordError(value.password))}
        disabled={disabled}
      />
    </>
  );
}
