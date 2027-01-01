import { colors, radius, spacing } from "@sadaksetu/tokens";
import { randomUUID } from "expo-crypto";
import { Image } from "expo-image";
import { useState } from "react";
import { StyleSheet, View } from "react-native";
import {
  sendFeedback,
  type Feedback,
  type NotFixedReason,
} from "../api/feedback";
import { ApiError, messageOf } from "../api/client";
import { AppText, Button, Card, Message, SectionTitle } from "../components";
import {
  checkDraft,
  nextDisputeText,
  REASONS,
  type AnswerDraft,
  type DraftErrors,
} from "./feedback";

interface Props {
  feedback: Feedback;
  draft: AnswerDraft;
  onChange: (draft: AnswerDraft) => void;
  onOpenCamera: () => void;
  onSent: () => void;
}

export function AnswerForm({
  feedback,
  draft,
  onChange,
  onOpenCamera,
  onSent,
}: Props) {
  const [request, setRequest] = useState({ draft, id: randomUUID() });
  const [errors, setErrors] = useState<DraftErrors>({});
  const [isSending, setSending] = useState(false);
  const [problem, setProblem] = useState<unknown>();

  // Another answer is another request, and a retry of the same one is not.
  if (request.draft !== draft) {
    setRequest({ draft, id: randomUUID() });
  }

  function change(changes: AnswerDraft) {
    setErrors({});
    onChange({ ...draft, ...changes });
  }

  async function submit() {
    const found = checkDraft(draft);
    setErrors(found);
    if (Object.keys(found).length > 0) {
      return;
    }
    const isNotFixed = draft.answer === "NOT_FIXED";
    setSending(true);
    setProblem(undefined);
    try {
      await sendFeedback(feedback.issueId, {
        clientRequestId: request.id,
        answer: draft.answer!,
        reason: isNotFixed ? draft.reason : undefined,
        photo: isNotFixed ? draft.photo : undefined,
        phoneLocation:
          isNotFixed && draft.photo && draft.phoneLocation
            ? await draft.phoneLocation
            : { state: "unavailable" },
      });
      onSent();
    } catch (error) {
      setProblem(error);
    } finally {
      setSending(false);
    }
  }

  const note = nextDisputeText(feedback);
  return (
    <Card>
      <View style={styles.form}>
        <SectionTitle
          title={feedback.answer ? "Change your answer" : "Your answer"}
        />
        <View style={styles.answers}>
          <Choice
            label="Yes, fixed"
            isChosen={draft.answer === "YES_FIXED"}
            disabled={isSending}
            onPress={() => change({ answer: "YES_FIXED" })}
          />
          <Choice
            label="Not fixed"
            isChosen={draft.answer === "NOT_FIXED"}
            disabled={isSending}
            onPress={() => change({ answer: "NOT_FIXED" })}
          />
        </View>
        <Problem text={errors.answer} />
        {draft.answer === "NOT_FIXED" && (
          <>
            {note && (
              <Message kind="info" title="Before you send" message={note} />
            )}
            <SectionTitle title="What is wrong?" />
            {(Object.keys(REASONS) as NotFixedReason[]).map((reason) => (
              <Choice
                key={reason}
                label={REASONS[reason]}
                isChosen={draft.reason === reason}
                disabled={isSending}
                onPress={() => change({ reason })}
              />
            ))}
            <Problem text={errors.reason} />
            {draft.photo ? (
              <>
                <Image
                  source={{ uri: draft.photo.uri }}
                  contentFit="cover"
                  style={styles.picture}
                  accessibilityLabel="Your new photo"
                />
                <Button
                  kind="secondary"
                  icon="close"
                  label="Remove the photo"
                  disabled={isSending}
                  onPress={() => change({ photo: undefined })}
                />
                <AppText variant="meta" color="textMuted">
                  The time and the location of the phone are sent with the
                  photo.
                </AppText>
              </>
            ) : (
              <Button
                kind="secondary"
                icon="addPhoto"
                label="Add a photo (optional)"
                disabled={isSending}
                onPress={onOpenCamera}
              />
            )}
          </>
        )}
        {problem !== undefined && (
          <Message
            title="Your answer was not sent"
            message={
              problem instanceof ApiError && problem.status === 0
                ? `${problem.message} Keep the app open and try again.`
                : messageOf(problem)
            }
          />
        )}
        <Button
          size="large"
          label="Send your answer"
          loading={isSending}
          onPress={submit}
        />
        <AppText variant="meta" color="textMuted">
          Your answer goes to SMKC. If it is not fixed, you will read here what
          they decide.
        </AppText>
      </View>
    </Card>
  );
}

interface ChoiceProps {
  label: string;
  isChosen: boolean;
  disabled: boolean;
  onPress: () => void;
}

function Choice({ label, isChosen, disabled, onPress }: ChoiceProps) {
  return (
    <Button
      kind={isChosen ? "positive" : "secondary"}
      icon={isChosen ? "checkCircle" : undefined}
      label={label}
      selected={isChosen}
      disabled={disabled}
      onPress={onPress}
      style={styles.choice}
    />
  );
}

function Problem({ text }: { text: string | undefined }) {
  return (
    text && (
      <AppText variant="meta" color="danger" accessibilityLiveRegion="polite">
        {text}
      </AppText>
    )
  );
}

const styles = StyleSheet.create({
  form: { gap: spacing.sm },
  answers: { flexDirection: "row", gap: spacing.xs },
  choice: { flexGrow: 1 },
  picture: {
    height: 220,
    backgroundColor: colors.greenPale,
    borderRadius: radius.xl,
  },
});
