import type { Metadata } from "next";
import { messages } from "@/messages";
import { readIssueId } from "@/server/issueId";
import { StaffScreen } from "@/session/StaffScreen";
import { AuditLog } from "./AuditLog";

const { auditLog } = messages;

export const metadata: Metadata = {
  title: `${auditLog.title} · ${messages.app.name}`,
};

export default async function AuditLogPage({
  searchParams,
}: PageProps<"/audit-log">) {
  const { issue } = await searchParams;
  const issueId = issue === undefined ? undefined : readIssueId(String(issue));
  return (
    <StaffScreen
      role="ADMIN"
      title={auditLog.title}
      note={auditLog.note}
      currentHref="/audit-log"
    >
      <AuditLog key={issueId} issueId={issueId} />
    </StaffScreen>
  );
}
