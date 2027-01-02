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
  const { id, reference, saved } = useLocalSearchParams<{
    id?: string;
    reference?: string;
    // What waits on the phone.
    saved?: "report" | "support";
  }>();
  return (
    <Screen header={<Header />}>
      <View style={styles.content}>
        <Card>
          <View style={styles.summary}>
            <Icon
              name={saved ? "schedule" : "checkCircle"}
              size={48}
              color="textGreen"
            />
            <AppText
              variant="display"
              color="textDark"
              align="center"
              accessibilityRole="header"
            >
              {titleFor(id, saved)}
            </AppText>
            <AppText variant="bodyLarge" color="textMuted" align="center">
              {noteFor(id, saved)}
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

function titleFor(id?: string, saved?: string): string {
  if (saved) {
    return "Saved on this phone";
  }
  return id ? "Report sent" : "Thank you";
}

function noteFor(id?: string, saved?: string): string {
  if (saved === "support") {
    return "Your answer is sent when there is a connection and the app is open. Your photo and description are kept until then.";
  }
  if (saved) {
    return "Your report is sent when there is a connection and the app is open. You get a reference number then.";
  }
  return id
    ? "An SMKC Officer will review it. You can follow it in My reports."
    : "Your answer was added to the report that was already there. No new report was made.";
}

const styles = StyleSheet.create({
  content: { gap: spacing.sm, paddingHorizontal: spacing.md },
  summary: { alignItems: "center", gap: spacing.xs },
  reference: { alignItems: "center", paddingTop: spacing.xs },
});
