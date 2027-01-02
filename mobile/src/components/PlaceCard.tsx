import { spacing } from "@sadaksetu/tokens";
import { useState } from "react";
import { StyleSheet, View } from "react-native";
import { openDirections } from "../jobs/openDirections";
import type { Coordinates } from "../report/draft";
import { AppText } from "./AppText";
import { Button } from "./Button";
import { Card } from "./Card";
import { MapPicker } from "./MapPicker";
import { Message } from "./Message";
import { SectionTitle } from "./SectionTitle";

interface Props extends Coordinates {
  // Where the citizen's phone was, which can be nearer to the problem.
  phone?:
    (Coordinates & { accuracyM: number | null; distanceM: number }) | null;
}

export function PlaceCard({ latitude, longitude, phone }: Props) {
  const [hasFailed, setFailed] = useState(false);
  // The map moves only when the place changes, not on every render.
  const [pin] = useState({ latitude, longitude });
  const [phonePlace] = useState(
    () => phone && { state: "found" as const, ...phone },
  );
  return (
    <Card>
      <View style={styles.section}>
        <SectionTitle
          title="Place"
          note={`${latitude.toFixed(5)}, ${longitude.toFixed(5)}`}
        />
        <MapPicker
          pin={pin}
          ownPin={phonePlace ?? undefined}
          phoneLocation={phonePlace ?? undefined}
        />
        {phone !== undefined && (
          <AppText>
            {phone
              ? `The dot is the citizen's phone, ${phone.distanceM} m from the pin${phone.accuracyM === null ? "" : `, accurate to ${Math.round(phone.accuracyM)} m`}.`
              : "The citizen's phone sent no location, so there is only the pin."}
          </AppText>
        )}
        {hasFailed && (
          <Message
            title="No map app was found"
            message="Use the numbers above to find the place."
          />
        )}
        <Button
          kind="secondary"
          icon="nearMe"
          label="Directions"
          onPress={() => openDirections(pin).catch(() => setFailed(true))}
        />
      </View>
    </Card>
  );
}

const styles = StyleSheet.create({ section: { gap: spacing.sm } });
