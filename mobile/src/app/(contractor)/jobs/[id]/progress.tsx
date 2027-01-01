import { useLocalSearchParams } from "expo-router";
import { sendProgress } from "../../../../api/jobs";
import { EvidenceForm } from "../../../../jobs/EvidenceForm";

export default function ProgressScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  return (
    <EvidenceForm
      title="Progress photo"
      hint="Show the work of today. Stay out of the traffic."
      maxPhotos={1}
      noteLabel="What was done today? (optional)"
      sendLabel="Send progress photo"
      sendNote="This does not finish the job. The time and the location of the phone are sent with the photo."
      send={(evidence) => sendProgress(id, evidence)}
    />
  );
}
