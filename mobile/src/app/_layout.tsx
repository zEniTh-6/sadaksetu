import { colors } from "@sadaksetu/tokens";
import { useFonts } from "expo-font";
import { Stack } from "expo-router";
import { fontFiles } from "../theme/fonts";

export default function RootLayout() {
  const [loaded, error] = useFonts(fontFiles);
  // If the fonts cannot be loaded, the app still works with the system font.
  if (!loaded && !error) {
    return null;
  }
  return (
    <Stack
      screenOptions={{
        headerShown: false,
        contentStyle: { backgroundColor: colors.page },
      }}
    />
  );
}
