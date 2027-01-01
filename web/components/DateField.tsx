import { useId } from "react";
import styles from "./Field.module.css";
import { FieldFrame } from "./FieldFrame";

interface Props {
  label: string;
  // As YYYY-MM-DD, or empty.
  value: string;
  onChange: (value: string) => void;
  min?: string;
  hint?: string;
  error?: string;
  required?: boolean;
  disabled?: boolean;
}

export function DateField({
  label,
  value,
  onChange,
  min,
  hint,
  error,
  required = true,
  disabled,
}: Props) {
  const id = useId();
  return (
    <FieldFrame id={id} label={label} hint={hint} error={error}>
      <input
        id={id}
        type="date"
        value={value}
        min={min}
        disabled={disabled}
        className={styles.control}
        aria-required={required}
        aria-invalid={error !== undefined}
        aria-describedby={hint || error ? `${id}-note` : undefined}
        onChange={(event) => onChange(event.target.value)}
      />
    </FieldFrame>
  );
}
