import { useLocalSearchParams } from "expo-router";
import { sendNewPhoto } from "../../../api/issues";
import { EvidenceForm } from "../../../jobs/EvidenceForm";
import { reloadPhotos } from "../../../lib/photoVersion";

export default function NewPhotoScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  return (
    <EvidenceForm
      title="New photo"
      hint="Point at the pothole and include some of the road around it. Stay out of the traffic."
      maxPhotos={1}
      sendLabel="Send new photo"
      sendNote="This replaces the photo of your report. The time and the location of the phone are sent with it."
      send={async (evidence) => {
        await sendNewPhoto(id, evidence);
        reloadPhotos();
      }}
    />
  );
}
