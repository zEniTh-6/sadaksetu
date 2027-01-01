import type { Metadata } from "next";
import { messages } from "@/messages";
import { StaffScreen } from "@/session/StaffScreen";
import { DisputeList } from "./DisputeList";

const { disputes } = messages;

export const metadata: Metadata = {
  title: `${disputes.title} · ${messages.app.name}`,
};

export default function DisputeListPage() {
  return (
    <StaffScreen
      role="ADMIN"
      title={disputes.title}
      note={disputes.note}
      currentHref="/disputes"
    >
      <DisputeList />
    </StaffScreen>
  );
}
