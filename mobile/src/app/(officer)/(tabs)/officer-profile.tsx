import { spacing } from "@sadaksetu/tokens";
import { useRouter } from "expo-router";
import { StyleSheet, View } from "react-native";
import { signOut } from "../../../api/accounts";
import {
  Button,
  Card,
  Header,
  Screen,
  SectionTitle,
} from "../../../components";
import { useSession } from "../../../session/session";

export default function OfficerProfileScreen() {
  const router = useRouter();
  const user = useSession()?.user;
  return (
    <Screen header={<Header />}>
      <View style={styles.content}>
        <Card>
          <SectionTitle
            title={user?.fullName ?? ""}
            note={`SMKC Officer, +91 ${user?.phone ?? ""}`}
          />
        </Card>
        <Button
          kind="secondary"
          label="Terms and privacy"
          onPress={() => router.push("/privacy")}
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
  content: { gap: spacing.xs, paddingHorizontal: spacing.md },
});
