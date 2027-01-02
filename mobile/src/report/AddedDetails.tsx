import { spacing } from "@sadaksetu/tokens";
import { useRouter } from "expo-router";
import { StyleSheet, View } from "react-native";
import type { Issue } from "../api/issues";
import { AppText, Button, Card, Message, SectionTitle } from "../components";
import { formatDate, formatDateTime } from "../lib/dates";

// What SMKC asked, and what the citizen can add to a rejected report.
export function AddedDetails({ issue }: { issue: Issue }) {
  const router = useRouter();
  const { questions, rejection } = issue;
  return (
    <>
      {issue.isSiteCheckPlanned && (
        <Message
          kind="info"
          icon="pinDrop"
          title="An SMKC Officer will check the place"
          message="You will read here what SMKC decides."
        />
      )}
      {[...questions].reverse().map((entry) => (
        <Card key={entry.id}>
          <View style={styles.section}>
            <SectionTitle
              title="SMKC asks you"
              note={formatDateTime(entry.askedAt)}
            />
            <AppText variant="input">{entry.question}</AppText>
            {entry.answer && (
              <>
                <AppText variant="labelStrong">Your answer</AppText>
                <AppText>{entry.answer}</AppText>
              </>
            )}
            {entry.canAnswer && (
              <>
                <Button
                  label="Answer"
                  onPress={() =>
                    router.push(`/add-details/${issue.id}?question=${entry.id}`)
                  }
                />
                <AppText variant="meta" color="textMuted">
                  {`You can answer once, until ${formatDate(entry.answerUntil)}.`}
                </AppText>
              </>
            )}
          </View>
        </Card>
      ))}
      {rejection?.canAdd && (
        <Card>
          <View style={styles.section}>
            <SectionTitle title="Is this a mistake?" />
            <AppText>
              Add what was missing, for example the exact place or a new photo.
              SMKC then looks at your report again.
            </AppText>
            <Button
              label="Add details"
              onPress={() => router.push(`/add-details/${issue.id}`)}
            />
            <AppText variant="meta" color="textMuted">
              {`You can do this once, until ${formatDate(rejection.addUntil)}.`}
            </AppText>
          </View>
        </Card>
      )}
      {rejection?.detail && (
        <Card>
          <View style={styles.section}>
            <SectionTitle
              title="What you added"
              note={formatDateTime(rejection.detail.sentAt)}
            />
            <AppText>{rejection.detail.details}</AppText>
            <Message
              kind="info"
              title={
                rejection.detail.decisionReason
                  ? "SMKC looked at it again and keeps its decision"
                  : "SMKC is looking at your report again"
              }
              message={rejection.detail.decisionReason ?? undefined}
            />
          </View>
        </Card>
      )}
    </>
  );
}

const styles = StyleSheet.create({ section: { gap: spacing.sm } });
