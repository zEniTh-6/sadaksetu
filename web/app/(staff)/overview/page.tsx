import type { Metadata } from "next";
import { messages } from "@/messages";
import { StaffScreen } from "@/session/StaffScreen";
import { Numbers } from "./Numbers";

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
      <Numbers />
    </StaffScreen>
  );
}
