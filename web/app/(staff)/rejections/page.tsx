import type { Metadata } from "next";
import { messages } from "@/messages";
import { StaffScreen } from "@/session/StaffScreen";
import { RejectionList } from "./RejectionList";

const { rejections } = messages;

export const metadata: Metadata = {
  title: `${rejections.title} · ${messages.app.name}`,
};

export default function RejectionListPage() {
  return (
    <StaffScreen
      role="ADMIN"
      title={rejections.title}
      note={rejections.note}
      currentHref="/rejections"
    >
      <RejectionList />
    </StaffScreen>
  );
}
