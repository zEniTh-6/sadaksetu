import { spacing } from "@sadaksetu/tokens";
import { useState } from "react";
import { StyleSheet, View } from "react-native";
import { messageOf } from "../api/client";
import { withdrawReport, type WithdrawReason } from "../api/issues";
import {
  AppText,
  Button,
  Card,
  Message,
  SectionTitle,
  TextField,
} from "../components";

const REASONS: Record<WithdrawReason, string> = {
  WRONG_PLACE: "The place is wrong",
  SENT_BY_MISTAKE: "Sent by mistake",
  ALREADY_FIXED: "It is already fixed",
  OTHER: "Another reason",
};

// Only until an Officer has reviewed the report.
export function WithdrawReport({
  issueId,
  onWithdrawn,
}: {
  issueId: number;
  onWithdrawn: () => void;
}) {
  const [isAsking, setAsking] = useState(false);
  const [reason, setReason] = useState<WithdrawReason>();
  const [details, setDetails] = useState("");
  const [isChecked, setChecked] = useState(false);
  const [isSending, setSending] = useState(false);
  const [error, setError] = useState<unknown>();
  const needsDetails = reason === "OTHER" && !details.trim();

  async function withdraw() {
    setChecked(true);
    if (!reason || needsDetails) {
      return;
    }
    setSending(true);
    setError(undefined);
    try {
      await withdrawReport(issueId, reason, details.trim());
      onWithdrawn();
    } catch (problem) {
      setError(problem);
    }
    setSending(false);
  }

  if (!isAsking) {
    return (
      <Button
        kind="secondary"
        icon="close"
        label="Withdraw report"
        onPress={() => setAsking(true)}
      />
    );
  }
  return (
    <Card>
      <View style={styles.form}>
        <SectionTitle title="Withdraw this report?" />
        <AppText>
          SMKC will not work on it. You cannot undo this, but you can send a new
          report. SMKC keeps a record.
        </AppText>
        {(Object.keys(REASONS) as WithdrawReason[]).map((key) => (
          <Button
            key={key}
            kind={reason === key ? "positive" : "secondary"}
            icon={reason === key ? "checkCircle" : undefined}
            label={REASONS[key]}
            selected={reason === key}
            disabled={isSending}
            onPress={() => setReason(key)}
          />
        ))}
        {isChecked && !reason && (
          <AppText variant="meta" color="danger">
            Choose a reason
          </AppText>
        )}
        {reason === "OTHER" && (
          <TextField
            label="What is the reason?"
            multiline
            value={details}
            onChangeText={setDetails}
            maxLength={900}
            editable={!isSending}
            error={isChecked && needsDetails ? "Write the reason" : undefined}
          />
        )}
        {error !== undefined && (
          <Message
            title="The report was not withdrawn"
            message={messageOf(error)}
          />
        )}
        <Button
          kind="danger"
          label="Yes, withdraw it"
          loading={isSending}
          onPress={withdraw}
        />
        <Button
          kind="secondary"
          label="Keep the report"
          disabled={isSending}
          onPress={() => setAsking(false)}
        />
      </View>
    </Card>
  );
}

const styles = StyleSheet.create({ form: { gap: spacing.sm } });
