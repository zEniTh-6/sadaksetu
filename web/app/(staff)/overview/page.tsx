import type { Metadata } from "next";
import { messages } from "@/messages";
import { StaffScreen } from "@/session/StaffScreen";
import { OverdueJobs } from "./OverdueJobs";

const { overview } = messages;

export const metadata: Metadata = {
  title: `${overview.title} · ${messages.app.name}`,
};

export default function OverviewPage() {
  return (
    <StaffScreen
      role="ADMIN"
      title={overview.title}
      note={overview.note}
      currentHref="/overview"
    >
      <OverdueJobs />
    </StaffScreen>
  );
}
