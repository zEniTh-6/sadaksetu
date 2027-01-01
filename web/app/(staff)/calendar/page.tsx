import type { Metadata } from "next";
import { messages } from "@/messages";
import { StaffScreen } from "@/session/StaffScreen";
import { PeriodList } from "./PeriodList";

const { calendar } = messages;

export const metadata: Metadata = {
  title: `${calendar.title} · ${messages.app.name}`,
};

export default function CalendarPage() {
  return (
    <StaffScreen
      role="ADMIN"
      title={calendar.title}
      note={calendar.note}
      currentHref="/calendar"
    >
      <PeriodList />
    </StaffScreen>
  );
}
