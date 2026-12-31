import type { Metadata } from "next";
import { readPage } from "@/lib/page";
import { messages } from "@/messages";
import { StaffScreen } from "@/session/StaffScreen";
import { AssignQueue } from "./AssignQueue";

const { assign } = messages;

export const metadata: Metadata = {
  title: `${assign.title} · ${messages.app.name}`,
};

export default async function AssignListPage({
  searchParams,
}: PageProps<"/assign">) {
  const { page } = await searchParams;
  return (
    <StaffScreen
      role="OFFICER"
      title={assign.title}
      note={assign.note}
      currentHref="/assign"
    >
      <AssignQueue page={readPage(page)} />
    </StaffScreen>
  );
}
