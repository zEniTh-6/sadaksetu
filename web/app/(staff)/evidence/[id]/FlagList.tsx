import { FlagChip } from "@/components/FlagChip";
import type { Flag } from "@/lib/issues";
import { messages } from "@/messages";

export function FlagList({ flags }: { flags: Flag[] }) {
  if (flags.length === 0) {
    return <p>{messages.evidence.noFlags}</p>;
  }
  return flags.map(({ id, type, reason }) => (
    <div key={id}>
      <FlagChip flag={type} />
      <p>{reason}</p>
    </div>
  ));
}
