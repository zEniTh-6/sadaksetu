import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { issueReference } from "@/lib/issues";
import { readPage } from "@/lib/page";
import { messages } from "@/messages";
import { mapTiles } from "@/server/config";
import { StaffScreen } from "@/session/StaffScreen";
import { ReportReview } from "./ReportReview";

type Props = PageProps<"/review/[id]">;

async function readId(params: Props["params"]): Promise<number> {
  const { id } = await params;
  if (!/^[1-9]\d{0,11}$/.test(id)) {
    notFound();
  }
  return Number(id);
}

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const reference = issueReference(await readId(params));
  return { title: `${reference} · ${messages.app.name}` };
}

export default async function ReportPage({ params, searchParams }: Props) {
  const id = await readId(params);
  const { page } = await searchParams;
  return (
    <StaffScreen
      role="OFFICER"
      title={issueReference(id)}
      back={{
        label: messages.report.back,
        href: `/review?page=${readPage(page)}`,
      }}
    >
      <ReportReview key={id} id={id} mapTiles={mapTiles()} />
    </StaffScreen>
  );
}
