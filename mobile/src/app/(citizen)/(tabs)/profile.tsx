import { spacing } from "@sadaksetu/tokens";
import { useRouter } from "expo-router";
import { StyleSheet, View } from "react-native";
import { signOut } from "../../../api/accounts";
import {
  AppText,
  Button,
  Card,
  Header,
  Screen,
  SectionTitle,
} from "../../../components";
import { useSession } from "../../../session/session";

export default function ProfileScreen() {
  const router = useRouter();
  const user = useSession()?.user;
  return (
    <Screen header={<Header />}>
      <View style={styles.content}>
        <Card>
          <SectionTitle
            title={user?.fullName ?? ""}
            note={`+91 ${user?.phone ?? ""}`}
          />
        </Card>
        <Button
          kind="secondary"
          icon="assignment"
          label="My reports"
          onPress={() => router.push("/my-reports")}
        />
        <Button
          kind="secondary"
          icon="explore"
          label="My ward"
          onPress={() => router.push("/ward")}
        />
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
        <AppText variant="meta" color="textMuted" align="center">
          Your name and number are never shown to other citizens.
        </AppText>
      </View>
    </Screen>
  );
}

const styles = StyleSheet.create({
  content: { gap: spacing.xs, paddingHorizontal: spacing.md },
});
