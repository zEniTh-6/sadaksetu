import type { Metadata } from "next";
import { readPage } from "@/lib/page";
import { messages } from "@/messages";
import { StaffScreen } from "@/session/StaffScreen";
import { ReviewQueue } from "./ReviewQueue";

export const metadata: Metadata = {
  title: `${messages.queue.title} · ${messages.app.name}`,
};

export default async function ReviewQueuePage({
  searchParams,
}: PageProps<"/review">) {
  const { page } = await searchParams;
  return (
    <StaffScreen
      role="OFFICER"
      title={messages.queue.title}
      note={messages.queue.note}
    >
      <ReviewQueue page={readPage(page)} />
    </StaffScreen>
  );
}
