import { spacing } from "@sadaksetu/tokens";
import { useState } from "react";
import { StyleSheet, View } from "react-native";
import { messageOf } from "../api/client";
import type {
  CheckFinding,
  NewCheckFinding,
  ProblemSize,
} from "../api/siteChecks";
import {
  AppText,
  Button,
  Card,
  Message,
  SectionTitle,
  TextField,
} from "../components";
import { useIsOpen } from "../lib/useIsOpen";
import {
  CHECK_FINDINGS,
  readCheckDraft,
  SIZES,
  type CheckDraft,
  type CheckErrors,
} from "./siteCheck";

export function CheckForm({
  save,
}: {
  save: (finding: NewCheckFinding, isOpen: () => boolean) => Promise<void>;
}) {
  // It closes as soon as the finding is saved on the phone.
  const isOpen = useIsOpen();
  const [draft, setDraft] = useState<CheckDraft>({ notes: "" });
  const [errors, setErrors] = useState<CheckErrors>({});
  const [isSaving, setSaving] = useState(false);
  const [problem, setProblem] = useState<unknown>();

  const change = (changes: Partial<CheckDraft>) => {
    setDraft({ ...draft, ...changes });
    setErrors({});
  };

  async function submit() {
    const result = readCheckDraft(draft);
    if ("errors" in result) {
      setErrors(result.errors);
      return;
    }
    setSaving(true);
    setProblem(undefined);
    try {
      await save(result.finding, isOpen);
    } catch (error) {
      setProblem(error);
    }
    setSaving(false);
  }

  const isNotFound = draft.finding === "NOT_FOUND";
  return (
    <Card>
      <View style={styles.form}>
        <SectionTitle title="What did you find?" />
        {(Object.keys(CHECK_FINDINGS) as CheckFinding[]).map((finding) => (
          <Choice
            key={finding}
            label={CHECK_FINDINGS[finding]}
            isChosen={draft.finding === finding}
            disabled={isSaving}
            onPress={() => change({ finding })}
          />
        ))}
        <Problem text={errors.finding} />
        {draft.finding === "CONFIRMED" && (
          <>
            <SectionTitle
              title="How large is it?"
              note="Proposed sizes, SMKC to confirm"
            />
            {(Object.keys(SIZES) as ProblemSize[]).map((size) => (
              <Choice
                key={size}
                label={`${SIZES[size].name}, ${SIZES[size].meaning}`}
                isChosen={draft.size === size}
                disabled={isSaving}
                onPress={() => change({ size })}
              />
            ))}
            <Problem text={errors.size} />
          </>
        )}
        <TextField
          label={isNotFound ? "Where did you look?" : "Notes (optional)"}
          multiline
          value={draft.notes}
          onChangeText={(notes) => change({ notes })}
          maxLength={1000}
          editable={!isSaving}
          error={errors.notes}
          hint={`${draft.notes.length} of 1000 characters`}
        />
        <AppText variant="meta" color="textMuted">
          You cannot change this after saving. It does not accept or reject the
          report. An Officer decides that on the dashboard.
        </AppText>
        {problem !== undefined && (
          <Message
            title="The finding was not saved"
            message={messageOf(problem)}
          />
        )}
        <Button
          size="large"
          label="Save finding"
          loading={isSaving}
          onPress={submit}
        />
      </View>
    </Card>
  );
}

function Choice({
  label,
  isChosen,
  disabled,
  onPress,
}: {
  label: string;
  isChosen: boolean;
  disabled: boolean;
  onPress: () => void;
}) {
  return (
    <Button
      kind={isChosen ? "positive" : "secondary"}
      icon={isChosen ? "checkCircle" : undefined}
      label={label}
      selected={isChosen}
      disabled={disabled}
      onPress={onPress}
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

const styles = StyleSheet.create({ form: { gap: spacing.sm } });
