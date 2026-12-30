import { useId, type ReactNode } from "react";
import styles from "./OptionList.module.css";

interface Option {
  id: number;
  content: ReactNode;
}

interface Props {
  label: string;
  options: Option[];
  selected: number | null;
  onSelect: (id: number) => void;
  error?: string;
  disabled?: boolean;
}

export function OptionList({
  label,
  options,
  selected,
  onSelect,
  error,
  disabled,
}: Props) {
  const name = useId();
  return (
    <fieldset
      className={styles.list}
      disabled={disabled}
      aria-describedby={error ? `${name}-error` : undefined}
    >
      <legend className={styles.legend}>{label}</legend>
      {options.map(({ id, content }) => (
        <label key={id} className={styles.option}>
          <input
            type="radio"
            name={name}
            checked={id === selected}
            onChange={() => onSelect(id)}
          />
          {content}
        </label>
      ))}
      {error && (
        <p id={`${name}-error`} className={styles.error}>
          {error}
        </p>
      )}
    </fieldset>
  );
}
