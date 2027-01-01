import type { Metadata } from "next";
import { EmptyState } from "@/components/EmptyState";
import { messages } from "@/messages";
import { StaffScreen } from "@/session/StaffScreen";

const { overview } = messages;

export const metadata: Metadata = {
  title: `${overview.title} · ${messages.app.name}`,
};

export default function OverviewPage() {
  return (
    <StaffScreen role="ADMIN" title={overview.title} currentHref="/overview">
      <EmptyState title={overview.empty} message={overview.emptyNote} />
    </StaffScreen>
  );
}
