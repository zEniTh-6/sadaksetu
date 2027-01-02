import { spacing } from "@sadaksetu/tokens";
import { useRouter } from "expo-router";
import { StyleSheet, View } from "react-native";
import {
  Button,
  Card,
  Header,
  Screen,
  SectionTitle,
} from "../../../components";
import { useSession } from "../../../session/session";
import { SignOutButton } from "../../../session/SignOutButton";

export default function AccountScreen() {
  const router = useRouter();
  const user = useSession()?.user;
  return (
    <Screen header={<Header />}>
      <View style={styles.content}>
        <Card>
          <SectionTitle
            title={user?.fullName ?? ""}
            note={`Contractor, +91 ${user?.phone ?? ""}`}
          />
        </Card>
        <Button
          kind="secondary"
          label="My track record"
          onPress={() => router.push("/track-record")}
        />
        <Button
          kind="secondary"
          label="Terms and privacy"
          onPress={() => router.push("/privacy")}
        />
        <SignOutButton />
      </View>
    </Screen>
  );
}

const styles = StyleSheet.create({
  content: { gap: spacing.xs, paddingHorizontal: spacing.md },
});
