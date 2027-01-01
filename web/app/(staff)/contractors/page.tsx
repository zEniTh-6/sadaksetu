import type { Metadata } from "next";
import { messages } from "@/messages";
import { StaffScreen } from "@/session/StaffScreen";
import { ContractorList } from "./ContractorList";

const { contractors } = messages;

export const metadata: Metadata = {
  title: `${contractors.title} · ${messages.app.name}`,
};

export default function ContractorsPage() {
  return (
    <StaffScreen
      role="ADMIN"
      title={contractors.title}
      note={contractors.note}
      currentHref="/contractors"
    >
      <ContractorList />
    </StaffScreen>
  );
}
