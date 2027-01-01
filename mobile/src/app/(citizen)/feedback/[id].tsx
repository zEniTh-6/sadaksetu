import { spacing } from "@sadaksetu/tokens";
import { useLocalSearchParams } from "expo-router";
import { useCallback, useState } from "react";
import { StyleSheet, View } from "react-native";
import { messageOf } from "../../../api/client";
import { findFeedback, type Feedback } from "../../../api/feedback";
import {
  AppText,
  Button,
  Card,
  ComparePhotos,
  EmptyState,
  Message,
  PhotoCamera,
  Screen,
  ScreenHeader,
  SectionTitle,
} from "../../../components";
import { AnswerForm } from "../../../feedback/AnswerForm";
import {
  ownAnswerText,
  replyText,
  type AnswerDraft,
} from "../../../feedback/feedback";
import { formatDate, formatDateTime } from "../../../lib/dates";
import { useLoad } from "../../../lib/useLoad";
import type { ReportPhoto } from "../../../report/draft";
import { findPhoneLocation } from "../../../report/phoneLocation";

export default function FeedbackScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const load = useCallback(() => findFeedback(id), [id]);
  const { data: feedback, error, isLoading, reload } = useLoad(load);
  const [draft, setDraft] = useState<AnswerDraft>({});
  const [isCameraOpen, setCameraOpen] = useState(false);
  const [isSent, setSent] = useState(false);

  function addPhoto(photo: ReportPhoto) {
    setDraft({ ...draft, photo, phoneLocation: findPhoneLocation() });
    setCameraOpen(false);
  }

  function finish() {
    setDraft({});
    setSent(true);
    reload();
  }

  if (isCameraOpen) {
    return (
      <Screen isFixed header={<ScreenHeader title="New photo" />}>
        <View style={styles.camera}>
          <PhotoCamera
            hint="Show the place as it is now. Stay out of the traffic."
            permissionReason="SMKC needs a photo that you take now."
            onPhoto={addPhoto}
          />
          <Button
            kind="secondary"
            label="Continue without a photo"
            onPress={() => setCameraOpen(false)}
          />
        </View>
      </Screen>
    );
  }
  return (
    <Screen
      header={<ScreenHeader title="Is it fixed?" note={feedback?.reference} />}
      isRefreshing={isLoading && feedback !== undefined}
      onRefresh={reload}
    >
      <View style={styles.content}>
        {error !== undefined && feedback && (
          <Message
            title="This page could not be updated"
            message={messageOf(error)}
          />
        )}
        {feedback && (
          <>
            {isSent && (
              <Message
                kind="info"
                icon="checkCircle"
                title="Thank you, your answer was saved"
              />
            )}
            <Repair feedback={feedback} />
            <State feedback={feedback} />
            {feedback.canAnswer && (
              <AnswerForm
                feedback={feedback}
                draft={draft}
                onChange={(changed) => {
                  setSent(false);
                  setDraft(changed);
                }}
                onOpenCamera={() => setCameraOpen(true)}
                onSent={finish}
              />
            )}
          </>
        )}
        {!feedback && isLoading && (
          <EmptyState kind="loading" title="Loading the repair" />
        )}
        {!feedback && !isLoading && (
          <EmptyState
            kind="error"
            title="The repair could not be loaded"
            message={messageOf(error)}
            actionLabel="Try again"
            onAction={reload}
          />
        )}
      </View>
    </Screen>
  );
}

function Repair({ feedback }: { feedback: Feedback }) {
  const verified = formatDate(feedback.verifiedAt);
  return (
    <Card>
      <View style={styles.section}>
        <SectionTitle title={`Verified by SMKC on ${verified}`} />
        <ComparePhotos
          photos={[
            {
              path: feedback.photos.before,
              label: "Before",
              note: `Reported ${formatDate(feedback.reportedAt)}`,
            },
            {
              path: feedback.photos.after,
              label: "After",
              note: `Verified ${verified}`,
            },
          ]}
        />
      </View>
    </Card>
  );
}

// What the person answered, and what SMKC made of it.
function State({ feedback }: { feedback: Feedback }) {
  const { answerUntil, canAnswer, hasOpenDispute, replies } = feedback;
  const own = ownAnswerText(feedback);
  const until =
    answerUntil &&
    (canAnswer
      ? `You can ${own ? "change your answer" : "answer"} until ${formatDateTime(answerUntil)}.`
      : `The time to answer ended on ${formatDateTime(answerUntil)}.`);
  return (
    <>
      {own && (
        <Card>
          <View style={styles.section}>
            <SectionTitle title="You answered" />
            <AppText>{own}</AppText>
          </View>
        </Card>
      )}
      {replies.map((reply) => (
        <Message
          key={`${reply.type}${reply.sentAt}`}
          kind="info"
          icon="gavel"
          {...replyText(reply)}
        />
      ))}
      {hasOpenDispute && (
        <Message
          kind="info"
          icon="schedule"
          title="SMKC looks at your answer"
          message="You will get a message when they have decided."
        />
      )}
      {until && <AppText color="textMuted">{until}</AppText>}
    </>
  );
}

const styles = StyleSheet.create({
  camera: { flex: 1, gap: spacing.sm, paddingHorizontal: spacing.md },
  content: { gap: spacing.md, paddingHorizontal: spacing.md },
  section: { gap: spacing.sm },
});
