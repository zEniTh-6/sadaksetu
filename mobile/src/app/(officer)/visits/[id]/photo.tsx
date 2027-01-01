import { useLocalSearchParams } from "expo-router";
import { sendSitePhoto } from "../../../../api/visits";
import { EvidenceForm } from "../../../../jobs/EvidenceForm";

export default function SitePhotoScreen() {
  const { submission } = useLocalSearchParams<{ submission: string }>();
  return (
    <EvidenceForm
      title="Site photo"
      hint="Show the place of the reported problem as it is now. Stay out of the traffic."
      maxPhotos={1}
      sendLabel="Send site photo"
      sendNote="The time and the location of the phone are sent with the photo."
      send={(evidence) => sendSitePhoto(submission, evidence)}
    />
  );
}
