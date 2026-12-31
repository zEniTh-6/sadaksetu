import type { Metadata } from "next";
import { readPage } from "@/lib/page";
import { messages } from "@/messages";
import { StaffScreen } from "@/session/StaffScreen";
import { PriorityQueue } from "./PriorityQueue";

const { prioritise } = messages;

export const metadata: Metadata = {
  title: `${prioritise.title} · ${messages.app.name}`,
};

export default async function PrioritisePage({
  searchParams,
}: PageProps<"/prioritise">) {
  const { page } = await searchParams;
  return (
    <StaffScreen
      role="OFFICER"
      title={prioritise.title}
      note={prioritise.note}
      currentHref="/prioritise"
    >
      <PriorityQueue page={readPage(page)} />
    </StaffScreen>
  );
}
