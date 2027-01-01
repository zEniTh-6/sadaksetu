import { spacing } from "@sadaksetu/tokens";
import { useRouter } from "expo-router";
import { useState } from "react";
import { StyleSheet, View } from "react-native";
import { messageOf } from "../../api/client";
import { chooseWard, findWard } from "../../api/feed";
import {
  AppText,
  Button,
  EmptyState,
  Message,
  Screen,
  ScreenHeader,
} from "../../components";
import { useLoad } from "../../lib/useLoad";

export default function WardScreen() {
  const router = useRouter();
  const { data, error, isLoading, reload } = useLoad(findWard);
  const [busyWith, setBusyWith] = useState<number>();
  const [failure, setFailure] = useState<string>();

  async function choose(wardNumber: number) {
    setBusyWith(wardNumber);
    setFailure(undefined);
    try {
      await chooseWard(wardNumber);
      router.back();
    } catch (problem) {
      setFailure(messageOf(problem));
      setBusyWith(undefined);
    }
  }

  return (
    <Screen header={<ScreenHeader title="My ward" />}>
      <View style={styles.content}>
        {!data &&
          (isLoading ? (
            <EmptyState kind="loading" title="Loading the wards" />
          ) : (
            <EmptyState
              kind="error"
              title="The wards could not be loaded"
              message={messageOf(error)}
              actionLabel="Try again"
              onAction={reload}
            />
          ))}
        {data?.wards.length === 0 && (
          <EmptyState
            icon="explore"
            title="Wards are not available yet"
            message="You can choose one when SMKC has shared the boundaries of its wards."
          />
        )}
        {data && data.wards.length > 0 && (
          <>
            <AppText variant="bodyLarge" color="textMuted">
              Home shows the open reports in this ward. Other people never see
              which ward you chose.
            </AppText>
            {failure && (
              <Message title="Your ward was not saved" message={failure} />
            )}
            <View style={styles.wards}>
              {data.wards.map((ward) => {
                const selected = ward === data.wardNumber;
                return (
                  <Button
                    key={ward}
                    style={styles.ward}
                    kind={selected ? "primary" : "secondary"}
                    label={`Ward ${ward}`}
                    selected={selected}
                    loading={busyWith === ward}
                    disabled={busyWith !== undefined}
                    onPress={() => choose(ward)}
                  />
                );
              })}
            </View>
          </>
        )}
      </View>
    </Screen>
  );
}

const styles = StyleSheet.create({
  content: { gap: spacing.md, paddingHorizontal: spacing.md },
  wards: { flexDirection: "row", flexWrap: "wrap", gap: spacing.xs },
  ward: { width: "31%" },
});
