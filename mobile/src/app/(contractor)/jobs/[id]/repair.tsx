import { useLocalSearchParams } from "expo-router";
import { useCallback, useState } from "react";
import { messageOf } from "../../../../api/client";
import { findJob } from "../../../../api/jobs";
import {
  Button,
  EmptyState,
  IssueImage,
  Screen,
  ScreenHeader,
} from "../../../../components";
import { EvidenceForm } from "../../../../jobs/EvidenceForm";
import { loadOrSaved } from "../../../../lib/savedCopy";
import { useLoad } from "../../../../lib/useLoad";
import { submitEvidence } from "../../../../offline/submitEvidence";

export default function RepairScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const load = useCallback(
    () => loadOrSaved(`job-${id}`, () => findJob(id)),
    [id],
  );
  const { data: loaded, error, isLoading, reload } = useLoad(load);
  const data = loaded?.data;
  const [isOriginalShown, setOriginalShown] = useState(true);

  if (!data) {
    return (
      <Screen header={<ScreenHeader title="Repair photos" />}>
        {isLoading ? (
          <EmptyState kind="loading" title="Loading the job" />
        ) : (
          <EmptyState
            kind="error"
            title="The job could not be loaded"
            message={messageOf(error)}
            actionLabel="Try again"
            onAction={reload}
          />
        )}
      </Screen>
    );
  }
  return (
    <EvidenceForm
      title="Repair photos"
      hint="Stand where the first photo was taken, so that it lies on the same part of the road."
      maxPhotos={data.maxRepairPhotos}
      overlay={
        isOriginalShown && (
          <IssueImage path={data.job.photoUrl} description="" height="100%" />
        )
      }
      cameraAction={
        <Button
          kind="secondary"
          icon={isOriginalShown ? "visibilityOff" : "visibility"}
          label={
            isOriginalShown ? "Hide the first photo" : "Show the first photo"
          }
          onPress={() => setOriginalShown(!isOriginalShown)}
        />
      }
      noteLabel="What was repaired? (optional)"
      sendLabel="Send to SMKC"
      sendNote="SMKC will check and close this job. The time and the location of the phone are sent with the photos."
      send={(evidence, isOpen) =>
        submitEvidence(
          { type: "REPAIR", issueId: data.job.issueId, jobId: data.job.jobId },
          data.job.reference,
          evidence,
          isOpen,
        )
      }
    />
  );
}
