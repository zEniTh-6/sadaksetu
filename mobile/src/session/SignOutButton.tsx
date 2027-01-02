import { useState } from "react";
import { signOut } from "../api/accounts";
import { Button, Message } from "../components";
import { useQueue } from "../offline/queue";
import { queueText } from "../offline/queueText";

export function SignOutButton() {
  const [isAsking, setAsking] = useState(false);
  const waiting = queueText(useQueue());
  if (!waiting || !isAsking) {
    return (
      <Button
        kind="secondary"
        icon="logout"
        label="Sign out"
        onPress={waiting ? () => setAsking(true) : signOut}
      />
    );
  }
  return (
    <>
      <Message
        title={`Sign out with ${waiting}?`}
        message="Nothing is lost, but it is only sent after you sign in again on this phone."
      />
      <Button label="Stay signed in" onPress={() => setAsking(false)} />
      <Button
        kind="secondary"
        icon="logout"
        label="Sign out anyway"
        onPress={signOut}
      />
    </>
  );
}
