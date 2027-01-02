import { spacing } from "@sadaksetu/tokens";
import { StyleSheet, View } from "react-native";
import { EmptyState, Header, Screen } from "../components";
import { useSession } from "../session/session";
import { SignOutButton } from "../session/SignOutButton";

export default function StaffScreen() {
  const session = useSession();
  return (
    <Screen header={<Header />}>
      <View style={styles.content}>
        <EmptyState
          icon="badge"
          title={`Hello, ${session?.user.fullName ?? ""}`}
          message="There are no screens for you in the app yet. Use the web dashboard."
        />
        <SignOutButton />
      </View>
    </Screen>
  );
}

const styles = StyleSheet.create({
  content: { gap: spacing.md, paddingHorizontal: spacing.md },
});
