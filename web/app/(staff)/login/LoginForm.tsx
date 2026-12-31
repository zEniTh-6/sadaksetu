"use client";

import { useRouter } from "next/navigation";
import { useEffect, useState } from "react";
import { Button } from "@/components/Button";
import { Card } from "@/components/Card";
import { Illustration } from "@/components/Illustration";
import { Message } from "@/components/Message";
import { TextField } from "@/components/TextField";
import { useAction } from "@/lib/useAction";
import { homePath } from "@/lib/user";
import { messages } from "@/messages";
import { useSession } from "@/session/SessionProvider";
import { SessionStatus } from "@/session/StaffScreen";
import styles from "./LoginForm.module.css";

const { login } = messages;

export function LoginForm() {
  const router = useRouter();
  const { state, signIn, idleMinutes } = useSession();
  const { busy, error, run } = useAction();
  const [phone, setPhone] = useState("");
  const [password, setPassword] = useState("");
  const [isChecked, setIsChecked] = useState(false);
  const home = state.status === "signedIn" ? homePath(state.user) : null;

  useEffect(() => {
    if (home) {
      router.replace(home);
    }
  }, [home, router]);

  if (state.status !== "signedOut") {
    return (
      <main className={styles.page}>
        <SessionStatus />
      </main>
    );
  }

  const phoneError = /^\d{10}$/.test(phone.trim())
    ? undefined
    : login.phoneInvalid;
  const passwordError = password ? undefined : login.passwordMissing;

  function submit() {
    setIsChecked(true);
    if (!phoneError && !passwordError) {
      void run(() => signIn(phone.trim(), password));
    }
  }

  return (
    <main className={styles.page}>
      <Card>
        <form
          className={styles.form}
          noValidate
          onSubmit={(event) => {
            event.preventDefault();
            submit();
          }}
        >
          <div>
            <p className={styles.app}>{messages.app.name}</p>
            <h1 className={styles.title}>{login.title}</h1>
            <p className={styles.note}>{login.note}</p>
          </div>
          {state.afterIdle && !error && (
            <Message
              kind="info"
              icon="schedule"
              title={login.idle}
              message={login.idleNote(idleMinutes)}
            />
          )}
          {error && <Message title={login.failed} message={error.message} />}
          <TextField
            label={login.phone}
            hint={login.phoneHint}
            type="tel"
            autoComplete="username"
            required
            value={phone}
            onChange={setPhone}
            error={isChecked ? phoneError : undefined}
          />
          <TextField
            label={login.password}
            type="password"
            autoComplete="current-password"
            required
            value={password}
            onChange={setPassword}
            error={isChecked ? passwordError : undefined}
          />
          <Button type="submit" label={login.submit} loading={busy} />
        </form>
      </Card>
      <Illustration />
    </main>
  );
}
