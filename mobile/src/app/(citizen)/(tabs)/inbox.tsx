import { spacing } from "@sadaksetu/tokens";
import { useRouter } from "expo-router";
import { StyleSheet, View } from "react-native";
import { EmptyState, Header, Screen } from "../../../components";

export default function InboxScreen() {
  const router = useRouter();
  return (
    <Screen header={<Header />}>
      <View style={styles.content}>
        <EmptyState
          icon="inbox"
          title="Not available yet"
          message="Messages about your reports will appear here. For now, open My reports to see how they are going."
          actionLabel="My reports"
          onAction={() => router.push("/my-reports")}
        />
      </View>
    </Screen>
  );
}

const styles = StyleSheet.create({
  content: { paddingHorizontal: spacing.md },
});
