import type { Metadata } from "next";
import { messages } from "@/messages";
import { StaffScreen } from "@/session/StaffScreen";
import { EscalationList } from "./EscalationList";

const { escalations } = messages;

export const metadata: Metadata = {
  title: `${escalations.title} · ${messages.app.name}`,
};

export default async function EscalationsPage({
  searchParams,
}: PageProps<"/escalations">) {
  const { show } = await searchParams;
  return (
    <StaffScreen
      role="ADMIN"
      title={escalations.title}
      note={escalations.note}
      currentHref="/escalations"
    >
      <EscalationList first={show === "paused" ? "paused" : "overdue"} />
    </StaffScreen>
  );
}
