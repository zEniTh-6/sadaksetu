import { useLocalSearchParams } from "expo-router";
import { EvidenceForm } from "../../../../jobs/EvidenceForm";
import { submitEvidence } from "../../../../offline/submitEvidence";

export default function SiteCheckPhotoScreen() {
  const { id, about } = useLocalSearchParams<{ id: string; about: string }>();
  return (
    <EvidenceForm
      title="Site photo"
      hint="Show the pothole, or the place where it should be. Stay out of the traffic."
      maxPhotos={1}
      sendLabel="Send site photo"
      sendNote="The time and the location of the phone are sent with the photo."
      send={(evidence, isOpen) =>
        submitEvidence(
          { type: "CHECK_PHOTO", siteCheckId: Number(id) },
          about,
          evidence,
          isOpen,
        )
      }
    />
  );
}
