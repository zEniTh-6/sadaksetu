import { colors } from "@sadaksetu/tokens";
import { Stack } from "expo-router";
import { ReportDraftProvider } from "../../../report/ReportDraftProvider";

export default function ReportLayout() {
  return (
    <ReportDraftProvider>
      <Stack
        screenOptions={{
          headerShown: false,
          contentStyle: { backgroundColor: colors.page },
        }}
      />
    </ReportDraftProvider>
  );
}
