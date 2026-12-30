import { colors } from "@sadaksetu/tokens";
import { Stack } from "expo-router";

export default function CitizenLayout() {
  return (
    <Stack
      screenOptions={{
        headerShown: false,
        contentStyle: { backgroundColor: colors.page },
      }}
    >
      <Stack.Screen name="(tabs)" />
    </Stack>
  );
}
