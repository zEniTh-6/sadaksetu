import { useId } from "react";
import styles from "./Field.module.css";
import { FieldFrame } from "./FieldFrame";

interface Props<Value extends string> {
  label: string;
  placeholder: string;
  options: Record<Value, string>;
  value: Value | "";
  onChange: (value: Value | "") => void;
  error?: string;
  required?: boolean;
  disabled?: boolean;
}

export function SelectField<Value extends string>({
  label,
  placeholder,
  options,
  value,
  onChange,
  error,
  required = true,
  disabled,
}: Props<Value>) {
  const id = useId();
  return (
    <FieldFrame id={id} label={label} error={error}>
      <select
        id={id}
        value={value}
        disabled={disabled}
        className={styles.control}
        aria-required={required}
        aria-invalid={error !== undefined}
        aria-describedby={error ? `${id}-note` : undefined}
        onChange={(event) => onChange(event.target.value as Value | "")}
      >
        <option value="">{placeholder}</option>
        {(Object.keys(options) as Value[]).map((key) => (
          <option key={key} value={key}>
            {options[key]}
          </option>
        ))}
      </select>
    </FieldFrame>
  );
}
