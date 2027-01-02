import { colors } from "@sadaksetu/tokens";
import { Stack, useGlobalSearchParams } from "expo-router";
import { ReportDraftProvider } from "../../../report/ReportDraftProvider";

export default function ReportLayout() {
  const { from } = useGlobalSearchParams<{ from?: string }>();
  return (
    <ReportDraftProvider from={from}>
      <Stack
        screenOptions={{
          headerShown: false,
          contentStyle: { backgroundColor: colors.page },
        }}
      />
    </ReportDraftProvider>
  );
}
