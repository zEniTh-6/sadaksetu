import { spacing } from "@sadaksetu/tokens";
import { StyleSheet, View } from "react-native";
import {
  AppText,
  Card,
  Screen,
  ScreenHeader,
  SectionTitle,
} from "../components";
import {
  PRIVACY_NOTICE,
  PRIVACY_NOTICE_VERSION,
} from "../session/privacyNotice";

export default function PrivacyScreen() {
  return (
    <Screen
      header={
        <ScreenHeader
          title="Terms and privacy"
          note={`Version ${PRIVACY_NOTICE_VERSION}`}
        />
      }
    >
      <View style={styles.content}>
        {PRIVACY_NOTICE.map(({ title, paragraphs }) => (
          <Card key={title}>
            <View style={styles.section}>
              <SectionTitle title={title} />
              {paragraphs.map((paragraph) => (
                <AppText key={paragraph} variant="bodyLarge">
                  {paragraph}
                </AppText>
              ))}
            </View>
          </Card>
        ))}
      </View>
    </Screen>
  );
}

const styles = StyleSheet.create({
  content: { gap: spacing.md, paddingHorizontal: spacing.md },
  section: { gap: spacing.xs },
});
