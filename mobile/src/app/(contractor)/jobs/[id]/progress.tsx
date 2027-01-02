import { useLocalSearchParams } from "expo-router";
import { EvidenceForm } from "../../../../jobs/EvidenceForm";
import { submitEvidence } from "../../../../offline/submitEvidence";

export default function ProgressScreen() {
  const { id, job, about } = useLocalSearchParams<{
    id: string;
    job: string;
    about: string;
  }>();
  return (
    <EvidenceForm
      title="Progress photo"
      hint="Show the work of today. Stay out of the traffic."
      maxPhotos={1}
      noteLabel="What was done today? (optional)"
      sendLabel="Send progress photo"
      sendNote="This does not finish the job. The time and the location of the phone are sent with the photo."
      send={(evidence, isOpen) =>
        submitEvidence(
          { type: "PROGRESS", issueId: Number(id), jobId: Number(job) },
          about,
          evidence,
          isOpen,
        )
      }
    />
  );
}
