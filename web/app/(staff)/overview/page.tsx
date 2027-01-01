import type { Metadata } from "next";
import { messages } from "@/messages";
import { StaffScreen } from "@/session/StaffScreen";
import { RepairMismatches } from "./RepairMismatches";

const { overview } = messages;

export const metadata: Metadata = {
  title: `${overview.title} · ${messages.app.name}`,
};

export default function OverviewPage() {
  return (
    <StaffScreen role="ADMIN" title={overview.title}>
      <RepairMismatches />
    </StaffScreen>
  );
}
