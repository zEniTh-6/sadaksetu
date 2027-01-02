import { colors } from "@sadaksetu/tokens";
import { useFonts } from "expo-font";
import { Stack } from "expo-router";
import { useEffect } from "react";
import { useOffline } from "../offline/useOffline";
import { loadSession, useSession } from "../session/session";
import { fontFiles } from "../theme/fonts";

export default function RootLayout() {
  const [areFontsLoaded, fontError] = useFonts(fontFiles);
  const session = useSession();
  useOffline();

  useEffect(() => {
    loadSession();
  }, []);

  // If the fonts cannot be loaded, the app still works with the system font.
  if ((!areFontsLoaded && !fontError) || session === undefined) {
    return null;
  }
  const role = session?.user.role;
  return (
    <Stack
      screenOptions={{
        headerShown: false,
        contentStyle: { backgroundColor: colors.page },
      }}
    >
      <Stack.Protected guard={session === null}>
        <Stack.Screen name="(auth)" />
      </Stack.Protected>
      <Stack.Protected guard={role === "CITIZEN"}>
        <Stack.Screen name="(citizen)" />
      </Stack.Protected>
      <Stack.Protected guard={role === "CONTRACTOR"}>
        <Stack.Screen name="(contractor)" />
      </Stack.Protected>
      <Stack.Protected guard={role === "OFFICER"}>
        <Stack.Screen name="(officer)" />
      </Stack.Protected>
      <Stack.Protected guard={role === "ADMIN"}>
        <Stack.Screen name="staff" />
      </Stack.Protected>
      <Stack.Protected guard={session !== null}>
        <Stack.Screen name="waiting" />
      </Stack.Protected>
      <Stack.Screen name="privacy" />
    </Stack>
  );
}
