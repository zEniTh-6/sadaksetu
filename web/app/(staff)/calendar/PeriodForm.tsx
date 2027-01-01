import { useState } from "react";
import { DateField } from "@/components/DateField";
import { SelectField } from "@/components/SelectField";
import { TextField } from "@/components/TextField";
import {
  addPeriod,
  changePeriod,
  type EditablePeriod,
  type PeriodDetails,
} from "@/lib/calendar";
import { messages } from "@/messages";
import { ActionDialog } from "../ActionDialog";

const { calendar } = messages;

type Effect = keyof typeof calendar.types;

export function effectOf(
  period: Pick<PeriodDetails, "type" | "appliesToHigh">,
): Effect {
  return period.appliesToHigh ? "RESTRICTED_HIGH" : period.type;
}

interface Props {
  // Undefined for a new one.
  period?: EditablePeriod;
  onDone: (result: unknown, message: string) => void;
  onClose: () => void;
}

export function PeriodForm({ period, ...rest }: Props) {
  const [name, setName] = useState(period?.name ?? "");
  const [effect, setEffect] = useState<Effect | "">(
    period ? effectOf(period) : "",
  );
  const [firstDay, setFirstDay] = useState(period?.firstDay ?? "");
  const [lastDay, setLastDay] = useState(period?.lastDay ?? "");
  const [isChecked, setIsChecked] = useState(false);
  const texts = period ? calendar.edit : calendar.add;
  const lastDayError = !lastDay
    ? calendar.dayMissing
    : lastDay < firstDay
      ? calendar.dayWrong
      : undefined;

  function submit() {
    setIsChecked(true);
    if (!name.trim() || !effect || !firstDay || lastDayError) {
      return null;
    }
    const details: PeriodDetails = {
      name,
      type: effect === "HOLIDAY" ? "HOLIDAY" : "RESTRICTED",
      appliesToHigh: effect === "RESTRICTED_HIGH",
      firstDay,
      lastDay,
    };
    return period ? changePeriod(period.id, details) : addPeriod(details);
  }

  return (
    <ActionDialog<unknown>
      {...rest}
      title={texts.title}
      note={`${calendar.fixed}.`}
      submitLabel={texts.submit}
      doneMessage={texts.done}
      onSubmit={submit}
    >
      {(busy) => (
        <>
          <TextField
            label={calendar.name}
            required
            maxLength={100}
            value={name}
            onChange={setName}
            error={isChecked && !name.trim() ? calendar.nameMissing : undefined}
            disabled={busy}
          />
          <SelectField
            label={calendar.type}
            placeholder={calendar.chooseType}
            options={calendar.types}
            value={effect}
            onChange={setEffect}
            error={isChecked && !effect ? calendar.chooseType : undefined}
            disabled={busy}
          />
          <DateField
            label={calendar.firstDay}
            value={firstDay}
            onChange={setFirstDay}
            error={isChecked && !firstDay ? calendar.dayMissing : undefined}
            disabled={busy}
          />
          <DateField
            label={calendar.lastDay}
            min={firstDay}
            value={lastDay}
            onChange={setLastDay}
            error={isChecked ? lastDayError : undefined}
            disabled={busy}
          />
        </>
      )}
    </ActionDialog>
  );
}
