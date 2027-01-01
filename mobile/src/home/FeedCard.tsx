import { useRouter } from "expo-router";
import { useState } from "react";
import { Share, StyleSheet } from "react-native";
import { messageOf } from "../api/client";
import type { FeedIssue } from "../api/feed";
import { supportIssue } from "../api/issues";
import { Button, Message, PhotoCard, type CardPhoto } from "../components";
import {
  ageOf,
  peopleText,
  placeOf,
  shareText,
  titleOf,
  updateOf,
} from "./feedTexts";

interface Props {
  issue: FeedIssue;
  isCompact?: boolean;
  onChanged: () => void;
}

export function FeedCard({ issue, isCompact, onChanged }: Props) {
  const [isBusy, setBusy] = useState(false);
  const [error, setError] = useState<string>();

  async function support() {
    setBusy(true);
    setError(undefined);
    try {
      await supportIssue(issue.id);
      onChanged();
    } catch (failure) {
      setError(messageOf(failure));
    } finally {
      setBusy(false);
    }
  }

  return (
    <>
      <PhotoCard
        status={issue.status}
        isBeingChecked={issue.isBeingChecked}
        age={ageOf(issue)}
        photos={photosOf(issue)}
        title={titleOf(issue)}
        place={placeOf(issue)}
        people={peopleText(issue.peopleAffected)}
        reference={`Ref #${issue.reference}`}
        update={updateOf(issue)}
        isCompact={isCompact}
        actions={
          <>
            <MainAction issue={issue} isBusy={isBusy} onSupport={support} />
            <Button
              style={styles.action}
              kind="secondary"
              icon="share"
              label="Share"
              onPress={() => {
                Share.share({ message: shareText(issue) }).catch(
                  () => undefined,
                );
              }}
            />
          </>
        }
      />
      {error && <Message title="Your answer was not saved" message={error} />}
    </>
  );
}

function MainAction({
  issue,
  isBusy,
  onSupport,
}: {
  issue: FeedIssue;
  isBusy: boolean;
  onSupport: () => void;
}) {
  const router = useRouter();
  if (issue.canAnswer) {
    return (
      <Button
        style={styles.action}
        kind="positive"
        icon="thumbUp"
        label="Is it fixed?"
        onPress={() => router.push(`/feedback/${issue.id}`)}
      />
    );
  }
  if (issue.isOwn) {
    return (
      <Button
        style={styles.action}
        kind="secondary"
        icon="assignment"
        label="Your report"
        onPress={() => router.push(`/my-reports/${issue.id}`)}
      />
    );
  }
  if (issue.status === "RESOLVED") {
    return null;
  }
  return (
    <Button
      style={styles.action}
      kind="secondary"
      icon={issue.isSupported ? "check" : "howToReg"}
      label={issue.isSupported ? "You face this too" : "I face this too"}
      disabled={issue.isSupported}
      loading={isBusy}
      onPress={onSupport}
    />
  );
}

function photosOf({ status, photos }: FeedIssue): CardPhoto[] {
  const isResolved = status === "RESOLVED";
  const shown: CardPhoto[] = [];
  if (photos.before) {
    shown.push({
      path: photos.before,
      description: isResolved ? "The pothole before the repair" : "The pothole",
      label: isResolved ? "before" : "location",
    });
  }
  if (isResolved && photos.after) {
    shown.push({
      path: photos.after,
      description: "The same place after the repair",
      label: "after",
    });
  }
  return shown;
}

const styles = StyleSheet.create({ action: { flex: 1 } });
