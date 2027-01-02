import { spacing } from "@sadaksetu/tokens";
import { useLocalSearchParams, useRouter } from "expo-router";
import { StyleSheet, View } from "react-native";
import {
  AppText,
  Button,
  Card,
  Header,
  Icon,
  Illustration,
  IssueImage,
  Screen,
} from "../../components";
import { SentPhotoCheck } from "../../report/SentPhotoCheck";

// Without an id, the person supported a report that was already there.
export default function ReportSentScreen() {
  const router = useRouter();
  const { id, reference } = useLocalSearchParams<{
    id?: string;
    reference?: string;
  }>();
  return (
    <Screen header={<Header />}>
      <View style={styles.content}>
        <Card>
          <View style={styles.summary}>
            <Icon name="checkCircle" size={48} color="textGreen" />
            <AppText
              variant="display"
              color="textDark"
              align="center"
              accessibilityRole="header"
            >
              {id ? "Report sent" : "Thank you"}
            </AppText>
            <AppText variant="bodyLarge" color="textMuted" align="center">
              {id
                ? "An SMKC Officer will review it. You can follow it in My reports."
                : "Your answer was added to the report that was already there. No new report was made."}
            </AppText>
            {reference && (
              <View style={styles.reference}>
                <AppText variant="meta" color="textMuted" align="center">
                  Your reference number
                </AppText>
                <AppText variant="title" color="textDark" selectable>
                  {reference}
                </AppText>
              </View>
            )}
          </View>
        </Card>
        {id && <SentPhotoCheck id={id} />}
        {id && (
          <IssueImage
            path={`/issues/${id}/thumbnail`}
            description="Your photo of the road problem"
            height={176}
          />
        )}
        {id && (
          <Button
            size="large"
            label="See my reports"
            onPress={() => {
              router.dismissTo("/");
              router.push("/my-reports");
            }}
          />
        )}
        <Button
          kind="secondary"
          icon="home"
          label="Back to Home"
          onPress={() => router.dismissTo("/")}
        />
        <Illustration />
      </View>
    </Screen>
  );
}

const styles = StyleSheet.create({
  content: { gap: spacing.sm, paddingHorizontal: spacing.md },
  summary: { alignItems: "center", gap: spacing.xs },
  reference: { alignItems: "center", paddingTop: spacing.xs },
});
