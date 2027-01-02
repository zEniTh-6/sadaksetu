import { useFocusEffect } from "expo-router";
import { useCallback, useState } from "react";
import { Message } from "../components";
import { followPhotoCheck, type PhotoCheck } from "./photoCheck";
import { PhotoDoubt } from "./PhotoDoubt";

// Asks about a doubted photo while the person is still at the place. It says
// nothing about other photos, because the check misses many potholes.
export function SentPhotoCheck({ id }: { id: string }) {
  const [check, setCheck] = useState<PhotoCheck>({ isChecking: true });

  // Also runs again after the person has sent a new photo.
  useFocusEffect(useCallback(() => followPhotoCheck(id, setCheck), [id]));

  const { issue } = check;
  if (issue?.photoDoubt) {
    const photoDoubt = { ...issue.photoDoubt, isConfirmed: true };
    return (
      <PhotoDoubt
        issue={issue}
        onKept={() =>
          setCheck({ isChecking: false, issue: { ...issue, photoDoubt } })
        }
      />
    );
  }
  return check.isChecking ? (
    <Message kind="info" icon="schedule" title="Checking your photo..." />
  ) : null;
}
