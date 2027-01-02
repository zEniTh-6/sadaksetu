import { spacing } from "@sadaksetu/tokens";
import { useRouter } from "expo-router";
import { useCallback, useEffect, useState } from "react";
import { StyleSheet, View } from "react-native";
import {
  AppText,
  Button,
  Icon,
  MapPicker,
  Message,
  Screen,
  ScreenHeader,
  StepProgress,
} from "../../../components";
import { isOutsideCity } from "../../../lib/geo";
import { readCity } from "../../../offline/refresh";
import { phoneLocationText, type Coordinates } from "../../../report/draft";
import { findLastPlace } from "../../../report/phoneLocation";
import { useReportDraft } from "../../../report/ReportDraftProvider";

export default function LocationStep() {
  const router = useRouter();
  const { draft, setPin, updatePhoneLocation } = useReportDraft();
  const { pin, phoneLocation } = draft;
  const [haveTilesFailed, setTilesFailed] = useState(false);
  const [lastPlace, setLastPlace] = useState<Coordinates>();
  const [isOutside, setOutside] = useState(false);
  const showTilesFailed = useCallback(() => setTilesFailed(true), []);

  useEffect(() => {
    updatePhoneLocation();
    findLastPlace().then(setLastPlace);
  }, [updatePhoneLocation]);

  async function confirm() {
    const city = await readCity();
    const isOutside = city !== undefined && isOutsideCity(pin!, city);
    setOutside(isOutside);
    if (!isOutside) {
      router.push("/report/description");
    }
  }

  function moveToPhone() {
    if (phoneLocation.state === "found") {
      const { latitude, longitude } = phoneLocation;
      setPin({ latitude, longitude });
    } else {
      updatePhoneLocation();
    }
  }

  return (
    <Screen isFixed header={<ScreenHeader title="Where is it?" />}>
      <View style={styles.content}>
        <StepProgress step={2} of={4} title="Location" />
        <AppText variant="bodyLarge" color="textMuted">
          {pin
            ? "Drag the pin to the exact spot, or tap the map."
            : "Tap the map to place the pin on the exact spot."}
        </AppText>
        <MapPicker
          pin={pin}
          phoneLocation={phoneLocation}
          lookAt={lastPlace}
          onPin={setPin}
          onTilesFailed={showTilesFailed}
        />
        {haveTilesFailed && (
          <Message
            title="Part of the map did not load"
            message="New map pictures need a connection. The pin still works."
          />
        )}
        {isOutside && (
          <Message
            title="This place is outside the city"
            message="SMKC only repairs roads in Sangli, Miraj and Kupwad. If the pin is in the wrong place, move it."
          />
        )}
        <View style={styles.phone} accessibilityLiveRegion="polite">
          <Icon name="myLocation" color="textGreen" />
          <View style={styles.phoneText}>
            <AppText color="textMuted">
              {phoneLocationText(phoneLocation)}
            </AppText>
          </View>
        </View>
        <Button
          kind="secondary"
          icon="nearMe"
          label={
            phoneLocation.state === "found"
              ? "Move the pin to my phone"
              : "Find my phone location again"
          }
          disabled={phoneLocation.state === "finding"}
          onPress={moveToPhone}
        />
        <Button
          size="large"
          label="Use this location"
          disabled={!pin}
          onPress={() => void confirm()}
        />
      </View>
    </Screen>
  );
}

const styles = StyleSheet.create({
  content: { flex: 1, gap: spacing.xs, paddingHorizontal: spacing.md },
  phone: { flexDirection: "row", alignItems: "center", gap: spacing.xs },
  phoneText: { flex: 1 },
});
