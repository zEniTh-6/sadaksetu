import { useLocalSearchParams } from "expo-router";
import { EvidenceForm } from "../../../../jobs/EvidenceForm";
import { submitEvidence } from "../../../../offline/submitEvidence";

export default function SitePhotoScreen() {
  const { id, submission, revisit, about } = useLocalSearchParams<{
    id: string;
    submission: string;
    revisit?: string;
    about: string;
  }>();
  return (
    <EvidenceForm
      title="Site photo"
      hint="Show the place of the reported problem as it is now. Stay out of the traffic."
      maxPhotos={1}
      sendLabel="Send site photo"
      sendNote="The time and the location of the phone are sent with the photo."
      send={(evidence, isOpen) =>
        submitEvidence(
          {
            type: "SITE_PHOTO",
            issueId: Number(id),
            submissionId: Number(submission),
            revisitId: revisit ? Number(revisit) : null,
          },
          about,
          evidence,
          isOpen,
        )
      }
    />
  );
}
