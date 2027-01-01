import type { Metadata } from "next";
import { messages } from "@/messages";
import { StaffScreen } from "@/session/StaffScreen";
import { InboxList } from "./InboxList";

const { inbox } = messages;

export const metadata: Metadata = {
  title: `${inbox.title} · ${messages.app.name}`,
};

export default function InboxPage() {
  return (
    <StaffScreen title={inbox.title} note={inbox.note} currentHref="/inbox">
      <InboxList />
    </StaffScreen>
  );
}
