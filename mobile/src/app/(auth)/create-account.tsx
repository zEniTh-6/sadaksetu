import { spacing } from "@sadaksetu/tokens";
import { useRouter } from "expo-router";
import { useState } from "react";
import { StyleSheet, View } from "react-native";
import { register, signIn } from "../../api/accounts";
import { messageOf } from "../../api/client";
import {
  AppText,
  Button,
  Card,
  Checkbox,
  Message,
  Screen,
  ScreenHeader,
  TextField,
} from "../../components";
import {
  cleanPhone,
  nameProblem,
  passwordProblem,
  phoneProblem,
} from "../../session/fields";
import { PRIVACY_NOTICE_VERSION } from "../../session/privacyNotice";

export default function CreateAccountScreen() {
  const router = useRouter();
  const [fullName, setFullName] = useState("");
  const [phone, setPhone] = useState("");
  const [password, setPassword] = useState("");
  const [hasAgreed, setAgreed] = useState(false);
  const [areProblemsShown, setProblemsShown] = useState(false);
  const [failure, setFailure] = useState<string>();
  const [isBusy, setBusy] = useState(false);

  const problems = {
    fullName: nameProblem(fullName),
    phone: phoneProblem(phone),
    password: passwordProblem(password),
    consent: hasAgreed
      ? undefined
      : "Agree to the terms and privacy notice to create an account",
  };
  const shown: Partial<typeof problems> = areProblemsShown ? problems : {};

  async function submit() {
    setProblemsShown(true);
    setFailure(undefined);
    if (Object.values(problems).some(Boolean)) {
      return;
    }
    setBusy(true);
    try {
      await register({
        fullName: fullName.trim(),
        phone,
        password,
        privacyNoticeVersion: PRIVACY_NOTICE_VERSION,
      });
    } catch (error) {
      setFailure(messageOf(error));
      setBusy(false);
      return;
    }
    try {
      await signIn(phone, password);
    } catch {
      setFailure("Your account is ready. Go back and sign in.");
      setBusy(false);
    }
  }

  return (
    <Screen
      header={<ScreenHeader title="Create account" note="For citizens" />}
    >
      <View style={styles.content}>
        <Card>
          <View style={styles.form}>
            <TextField
              label="Full name"
              value={fullName}
              onChangeText={setFullName}
              autoComplete="name"
              autoCapitalize="words"
              maxLength={100}
              error={shown.fullName}
            />
            <TextField
              label="Mobile number"
              prefix="+91"
              value={phone}
              onChangeText={(text) => setPhone(cleanPhone(text))}
              keyboardType="number-pad"
              autoComplete="tel-national"
              placeholder="10 digits"
              hint="You sign in with this number."
              error={shown.phone}
            />
            <TextField
              label="Password"
              isPassword
              value={password}
              onChangeText={setPassword}
              autoCapitalize="none"
              autoComplete="new-password"
              hint="At least 8 characters, with a letter and a digit. It cannot be reset yet, so keep it safe."
              error={shown.password}
            />
            <Checkbox
              label="I agree to the terms and privacy notice"
              isChecked={hasAgreed}
              onChange={setAgreed}
              error={shown.consent}
            />
            <Button
              kind="secondary"
              label="Read the terms and privacy notice"
              onPress={() => router.push("/privacy")}
            />
            {failure && <Message title={failure} />}
            <Button
              size="large"
              label="Create account"
              onPress={submit}
              loading={isBusy}
            />
          </View>
        </Card>
        <AppText variant="meta" color="textMuted" align="center">
          SMKC staff and contractors get their account from an Admin.
        </AppText>
      </View>
    </Screen>
  );
}

const styles = StyleSheet.create({
  content: { gap: spacing.md, paddingHorizontal: spacing.md },
  form: { gap: spacing.md },
});
