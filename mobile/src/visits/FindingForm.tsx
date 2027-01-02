import { spacing } from "@sadaksetu/tokens";
import { useState } from "react";
import { StyleSheet, View } from "react-native";
import { messageOf } from "../api/client";
import type { Finding, NewFinding, Visit } from "../api/visits";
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
  differsFromEarlier,
  FINDING_MEANINGS,
  FINDINGS,
  readDraft,
  type DraftErrors,
  type FindingDraft,
} from "./visit";

interface Props {
  save: (finding: NewFinding, isOpen: () => boolean) => Promise<void>;
  // All visits for this repair, also those of other Officers.
  visits: Visit[];
  // False when they could not be loaded. The form then asks in any case.
  areVisitsKnown?: boolean;
}

export function FindingForm({ save, visits, areVisitsKnown = true }: Props) {
  // It closes as soon as the finding is saved on the phone.
  const isOpen = useIsOpen();
  const [draft, setDraft] = useState<FindingDraft>({
    notes: "",
    differenceReason: "",
  });
  const [errors, setErrors] = useState<DraftErrors>({});
  const [isSaving, setSaving] = useState(false);
  const [problem, setProblem] = useState<unknown>();

  const change = (changes: Partial<FindingDraft>) => {
    setDraft({ ...draft, ...changes });
    setErrors({});
  };

  async function submit() {
    const result = readDraft(draft, visits, areVisitsKnown);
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
    } finally {
      setSaving(false);
    }
  }

  return (
    <Card>
      <View style={styles.form}>
        <SectionTitle title="What did you find?" />
        <View style={styles.findings}>
          {(Object.keys(FINDINGS) as Finding[]).map((finding) => {
            const isChosen = draft.finding === finding;
            return (
              <View key={finding}>
                <Button
                  kind={isChosen ? "positive" : "secondary"}
                  icon={isChosen ? "checkCircle" : undefined}
                  label={FINDINGS[finding]}
                  selected={isChosen}
                  disabled={isSaving}
                  onPress={() => change({ finding })}
                />
                <AppText variant="meta">{FINDING_MEANINGS[finding]}</AppText>
              </View>
            );
          })}
        </View>
        {errors.finding && (
          <AppText variant="meta" color="danger">
            {errors.finding}
          </AppText>
        )}
        {differsFromEarlier(draft.finding, visits) && (
          <TextField
            label="An earlier visit found something else. Why?"
            multiline
            value={draft.differenceReason}
            onChangeText={(differenceReason) => change({ differenceReason })}
            maxLength={1000}
            editable={!isSaving}
            error={errors.differenceReason}
          />
        )}
        {!areVisitsKnown && (
          <TextField
            label="If an earlier visit found something else, why? (optional)"
            multiline
            value={draft.differenceReason}
            onChangeText={(differenceReason) => change({ differenceReason })}
            maxLength={1000}
            editable={!isSaving}
          />
        )}
        <TextField
          label="Notes (optional)"
          multiline
          value={draft.notes}
          onChangeText={(notes) => change({ notes })}
          maxLength={1000}
          editable={!isSaving}
          hint={`${draft.notes.length} of 1000 characters`}
        />
        <AppText variant="meta" color="textMuted">
          You cannot change this after saving. An Admin decides about the
          repair.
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

const styles = StyleSheet.create({
  form: { gap: spacing.sm },
  findings: { gap: spacing.sm },
});
