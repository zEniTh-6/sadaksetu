import { SelectField } from "@/components/SelectField";
import type { Cause } from "@/lib/trackRecord";
import { messages } from "@/messages";
import { ReasonField } from "./ReasonField";

const { trackRecord } = messages;

interface Props {
  cause: Cause | "";
  onCause: (cause: Cause | "") => void;
  reason: string;
  onReason: (reason: string) => void;
  isChecked: boolean;
  disabled: boolean;
}

export function CauseFields({
  cause,
  onCause,
  reason,
  onReason,
  isChecked,
  disabled,
}: Props) {
  return (
    <>
      <SelectField
        label={trackRecord.cause}
        placeholder={trackRecord.chooseCause}
        options={trackRecord.causes}
        value={cause}
        onChange={onCause}
        error={isChecked && !cause ? trackRecord.chooseCause : undefined}
        disabled={disabled}
      />
      <ReasonField
        label={trackRecord.causeReason}
        hint={trackRecord.contractorReads}
        value={reason}
        onChange={onReason}
        isChecked={isChecked}
        disabled={disabled}
      />
    </>
  );
}
