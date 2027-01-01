import type { Metadata } from "next";
import { messages } from "@/messages";
import { StaffScreen } from "@/session/StaffScreen";
import { EvidenceQueue } from "./EvidenceQueue";
import { PublicationList } from "./PublicationList";
import { ReinspectionList } from "./ReinspectionList";

const { evidence } = messages;

export const metadata: Metadata = {
  title: `${evidence.title} · ${messages.app.name}`,
};

export default function EvidenceListPage() {
  return (
    <StaffScreen
      role="OFFICER"
      title={evidence.title}
      note={evidence.note}
      currentHref="/evidence"
    >
      <EvidenceQueue />
      <ReinspectionList />
      <PublicationList />
    </StaffScreen>
  );
}
