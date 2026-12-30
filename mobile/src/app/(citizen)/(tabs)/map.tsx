import { spacing } from "@sadaksetu/tokens";
import { useRouter } from "expo-router";
import { StyleSheet, View } from "react-native";
import { EmptyState, Header, Screen } from "../../../components";

export default function MapScreen() {
  const router = useRouter();
  return (
    <Screen header={<Header />}>
      <View style={styles.content}>
        <EmptyState
          icon="explore"
          title="Not available yet"
          message="The map with all reports is not available yet."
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
