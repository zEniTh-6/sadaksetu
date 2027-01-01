import type { Metadata } from "next";
import { messages } from "@/messages";
import { StaffScreen } from "@/session/StaffScreen";
import { PublicPhotoList } from "./PublicPhotoList";

const { publicPhotos } = messages.publishing;

export const metadata: Metadata = {
  title: `${publicPhotos.title} · ${messages.app.name}`,
};

export default function PublicPhotosPage() {
  return (
    <StaffScreen
      role="OFFICER"
      title={publicPhotos.title}
      note={publicPhotos.note}
      currentHref="/public-photos"
    >
      <PublicPhotoList />
    </StaffScreen>
  );
}
