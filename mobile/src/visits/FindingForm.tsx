import { spacing } from "@sadaksetu/tokens";
import { useState } from "react";
import { StyleSheet, View } from "react-native";
import { messageOf } from "../api/client";
import { saveFinding, type Finding, type Visit } from "../api/visits";
import {
  AppText,
  Button,
  Card,
  Message,
  SectionTitle,
  TextField,
} from "../components";
import {
  differsFromEarlier,
  FINDINGS,
  readDraft,
  type DraftErrors,
  type FindingDraft,
} from "./visit";

interface Props {
  visit: Visit;
  // All visits for this repair, also those of other Officers.
  visits: Visit[];
  onSaved: () => void;
}

export function FindingForm({ visit, visits, onSaved }: Props) {
  const [draft, setDraft] = useState<FindingDraft>({
    length: "",
    width: "",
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

  async function save() {
    const result = readDraft(draft, visits);
    if ("errors" in result) {
      setErrors(result.errors);
      return;
    }
    setSaving(true);
    setProblem(undefined);
    try {
      await saveFinding(visit.id, result.finding);
      onSaved();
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
        <View>
          {(Object.keys(FINDINGS) as Finding[]).map((finding) => {
            const isChosen = draft.finding === finding;
            return (
              <Button
                key={finding}
                kind={isChosen ? "positive" : "secondary"}
                icon={isChosen ? "checkCircle" : undefined}
                label={FINDINGS[finding]}
                selected={isChosen}
                disabled={isSaving}
                onPress={() => change({ finding })}
              />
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
        <TextField
          label={
            draft.finding === "NOT_REPAIRED"
              ? "Length in metres (optional)"
              : "Length in metres"
          }
          keyboardType="decimal-pad"
          value={draft.length}
          onChangeText={(length) => change({ length })}
          maxLength={7}
          editable={!isSaving}
          error={errors.length}
        />
        <TextField
          label={
            draft.finding === "NOT_REPAIRED"
              ? "Width in metres (optional)"
              : "Width in metres"
          }
          keyboardType="decimal-pad"
          value={draft.width}
          onChangeText={(width) => change({ width })}
          maxLength={7}
          editable={!isSaving}
          error={errors.width}
        />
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
          You cannot change this after saving. Approve or reject the repair on
          the web.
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
          onPress={save}
        />
      </View>
    </Card>
  );
}

const styles = StyleSheet.create({ form: { gap: spacing.sm } });
