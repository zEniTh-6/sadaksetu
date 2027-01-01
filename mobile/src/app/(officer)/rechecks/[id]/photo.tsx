import { useLocalSearchParams } from "expo-router";
import { sendRecheckPhoto } from "../../../../api/rechecks";
import { EvidenceForm } from "../../../../jobs/EvidenceForm";

export default function RecheckPhotoScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  return (
    <EvidenceForm
      title="Site photo"
      hint="Show the repaired place as it is now. Stay out of the traffic."
      maxPhotos={1}
      sendLabel="Send site photo"
      sendNote="The time and the location of the phone are sent with the photo."
      send={(evidence) => sendRecheckPhoto(id, evidence)}
    />
  );
}
