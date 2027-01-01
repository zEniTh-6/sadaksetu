import type { Metadata } from "next";
import { messages } from "@/messages";
import { StaffScreen } from "@/session/StaffScreen";
import { StaffList } from "./StaffList";

const { staff } = messages;

export const metadata: Metadata = {
  title: `${staff.title} · ${messages.app.name}`,
};

export default function StaffPage() {
  return (
    <StaffScreen
      role="ADMIN"
      title={staff.title}
      note={staff.note}
      currentHref="/staff"
    >
      <StaffList />
    </StaffScreen>
  );
}
