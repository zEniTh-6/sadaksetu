import type { Metadata } from "next";
import { messages } from "@/messages";
import { StaffScreen } from "@/session/StaffScreen";
import { DecisionQueue } from "./DecisionQueue";

const { repairs } = messages;

export const metadata: Metadata = {
  title: `${repairs.title} · ${messages.app.name}`,
};

export default function RepairListPage() {
  return (
    <StaffScreen role="ADMIN" title={repairs.title} note={repairs.note}>
      <DecisionQueue />
    </StaffScreen>
  );
}
