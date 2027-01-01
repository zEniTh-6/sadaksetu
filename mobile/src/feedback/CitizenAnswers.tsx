import { spacing } from "@sadaksetu/tokens";
import { StyleSheet, View } from "react-native";
import type { Reopening } from "../api/jobs";
import { AppText, Card, IssueImage, SectionTitle } from "../components";
import { formatDateTime } from "../lib/dates";
import { REASONS } from "./feedback";

interface Props {
  title: string;
  // What the Admin wrote.
  reason: string;
  answers: Reopening["answers"];
}

// For contractors and Officers, who do not see who answered.
export function CitizenAnswers({ title, reason, answers }: Props) {
  return (
    <Card>
      <View style={styles.section}>
        <SectionTitle title={title} note="SMKC wrote" />
        <AppText variant="input">{reason}</AppText>
        {answers.length > 0 && <SectionTitle title="What citizens say" />}
        {answers.map((answer, index) => (
          <View key={index} style={styles.answer}>
            <AppText variant="labelStrong" color="textDark">
              {REASONS[answer.reason]}
            </AppText>
            <AppText variant="meta" color="textMuted">
              {formatDateTime(answer.sentAt)}
            </AppText>
            {answer.photos.map(({ id, photoUrl }) => (
              <IssueImage
                key={id}
                path={photoUrl}
                description="Photo from a citizen"
                height={220}
              />
            ))}
          </View>
        ))}
      </View>
    </Card>
  );
}

const styles = StyleSheet.create({
  section: { gap: spacing.sm },
  answer: { gap: spacing.xxs },
});
