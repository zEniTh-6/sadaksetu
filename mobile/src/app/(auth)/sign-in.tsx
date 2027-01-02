import { colors, sizes, spacing } from "@sadaksetu/tokens";
import { useRouter } from "expo-router";
import { useEffect, useState } from "react";
import { Pressable, StyleSheet, View } from "react-native";
import { signIn } from "../../api/accounts";
import { messageOf } from "../../api/client";
import {
  AppText,
  Button,
  Card,
  Header,
  Illustration,
  Message,
  Screen,
  TextField,
} from "../../components";
import { findOwners, type WaitingOwner } from "../../offline/queueFiles";
import { ownerText } from "../../offline/queueText";
import { cleanPhone, phoneProblem } from "../../session/fields";

export default function SignInScreen() {
  const router = useRouter();
  const [isStaff, setStaff] = useState(false);
  const [phone, setPhone] = useState("");
  const [password, setPassword] = useState("");
  const [areProblemsShown, setProblemsShown] = useState(false);
  const [failure, setFailure] = useState<string>();
  const [isBusy, setBusy] = useState(false);
  const [owners, setOwners] = useState<WaitingOwner[]>([]);

  useEffect(() => {
    findOwners().then(setOwners, () => undefined);
  }, []);

  const phoneError = phoneProblem(phone);
  const passwordError = password ? undefined : "Enter your password";

  async function submit() {
    setProblemsShown(true);
    setFailure(undefined);
    if (phoneError || passwordError) {
      return;
    }
    setBusy(true);
    try {
      await signIn(phone, password);
    } catch (error) {
      setFailure(messageOf(error));
      setBusy(false);
    }
  }

  return (
    <Screen header={<Header />}>
      <View style={styles.content}>
        <View style={styles.titles}>
          <AppText
            variant="display"
            color="textDark"
            accessibilityRole="header"
          >
            {isStaff ? "Staff sign in" : "Sign in"}
          </AppText>
          <AppText variant="bodyLarge" color="textMuted">
            {isStaff
              ? "For SMKC Officers, Admins and contractors. Use the account that an Admin made for you."
              : "Report a pothole and follow it until it is fixed."}
          </AppText>
        </View>
        {owners.map((owner) => (
          <Message
            key={owner.phoneEnd}
            kind="info"
            icon="schedule"
            title="Not sent yet"
            message={ownerText(owner)}
          />
        ))}
        <Card>
          <View style={styles.form}>
            <TextField
              label="Mobile number"
              prefix="+91"
              value={phone}
              onChangeText={(text) => setPhone(cleanPhone(text))}
              keyboardType="number-pad"
              autoComplete="tel-national"
              placeholder="10 digits"
              error={areProblemsShown ? phoneError : undefined}
            />
            <TextField
              label="Password"
              isPassword
              value={password}
              onChangeText={setPassword}
              autoCapitalize="none"
              autoComplete="current-password"
              onSubmitEditing={submit}
              error={areProblemsShown ? passwordError : undefined}
            />
            {failure && <Message title={failure} />}
            <Button
              size="large"
              label="Sign in"
              onPress={submit}
              loading={isBusy}
            />
          </View>
        </Card>
        {!isStaff && (
          <Button
            kind="secondary"
            label="New here? Create account"
            onPress={() => router.push("/create-account")}
          />
        )}
        <Pressable
          style={styles.link}
          onPress={() => setStaff(!isStaff)}
          accessibilityRole="button"
        >
          <AppText variant="label" color="textGreen" align="center">
            {isStaff
              ? "Citizen? Sign in here"
              : "SMKC staff or contractor? Sign in here"}
          </AppText>
        </Pressable>
        <Illustration />
      </View>
    </Screen>
  );
}

const styles = StyleSheet.create({
  content: { gap: spacing.md, paddingHorizontal: spacing.md },
  titles: { gap: spacing.xxs },
  form: { gap: spacing.md },
  link: {
    minHeight: sizes.touchTarget,
    justifyContent: "center",
    backgroundColor: colors.page,
  },
});
