import type { Metadata } from "next";
import { messages } from "@/messages";
import { readIssueId } from "@/server/issueId";
import { RecordScreen } from "./RecordScreen";

const { trackRecord } = messages;

export const metadata: Metadata = {
  title: `${trackRecord.title} · ${messages.app.name}`,
};

export default async function TrackRecordPage({
  params,
}: PageProps<"/contractors/[id]/record">) {
  const id = readIssueId((await params).id);
  return <RecordScreen key={id} id={id} />;
}
