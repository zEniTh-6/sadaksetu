import { useId, type InputHTMLAttributes } from "react";
import styles from "./Field.module.css";
import { FieldFrame } from "./FieldFrame";

interface Props {
  label: string;
  value: string;
  onChange: (value: string) => void;
  hint?: string;
  error?: string;
  // More than one line.
  multiline?: boolean;
  type?: "text" | "tel" | "password";
  autoComplete?: InputHTMLAttributes<HTMLInputElement>["autoComplete"];
  maxLength?: number;
  required?: boolean;
  disabled?: boolean;
}

export function TextField({
  label,
  value,
  onChange,
  hint,
  error,
  multiline = false,
  type = "text",
  autoComplete = "off",
  required = false,
  ...rest
}: Props) {
  const id = useId();
  const shared = {
    ...rest,
    id,
    value,
    className: styles.control,
    "aria-required": required,
    "aria-invalid": error !== undefined,
    "aria-describedby": hint || error ? `${id}-note` : undefined,
  };
  return (
    <FieldFrame id={id} label={label} hint={hint} error={error}>
      {multiline ? (
        <textarea
          {...shared}
          rows={4}
          onChange={(event) => onChange(event.target.value)}
        />
      ) : (
        <input
          {...shared}
          type={type}
          autoComplete={autoComplete}
          onChange={(event) => onChange(event.target.value)}
        />
      )}
    </FieldFrame>
  );
}
