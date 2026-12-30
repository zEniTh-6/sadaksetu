import { spacing } from "@sadaksetu/tokens";
import { StyleSheet, View } from "react-native";
import { signOut } from "../api/accounts";
import { Button, EmptyState, Header, Screen } from "../components";
import { useSession } from "../session/session";

export default function StaffScreen() {
  const session = useSession();
  return (
    <Screen header={<Header />}>
      <View style={styles.content}>
        <EmptyState
          icon="badge"
          title={`Hello, ${session?.user.fullName ?? ""}`}
          message="The screens for Officers and contractors are not ready yet."
        />
        <Button
          kind="secondary"
          icon="logout"
          label="Sign out"
          onPress={signOut}
        />
      </View>
    </Screen>
  );
}

const styles = StyleSheet.create({
  content: { gap: spacing.md, paddingHorizontal: spacing.md },
});
