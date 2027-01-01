import { TextField } from "@/components/TextField";
import { messages } from "@/messages";

interface Props {
  label: string;
  hint?: string;
  value: string;
  onChange: (value: string) => void;
  isChecked: boolean;
  disabled: boolean;
}

export function ReasonField({ value, isChecked, ...field }: Props) {
  return (
    <TextField
      {...field}
      value={value}
      multiline
      maxLength={1000}
      required
      error={
        isChecked && !value.trim() ? messages.actions.reasonMissing : undefined
      }
    />
  );
}
