import { spacing } from "@sadaksetu/tokens";
import { useState } from "react";
import { StyleSheet, View } from "react-native";
import { openDirections } from "../jobs/openDirections";
import type { Coordinates } from "../report/draft";
import { Button } from "./Button";
import { Card } from "./Card";
import { MapPicker } from "./MapPicker";
import { Message } from "./Message";
import { SectionTitle } from "./SectionTitle";

export function PlaceCard({ latitude, longitude }: Coordinates) {
  const [hasFailed, setFailed] = useState(false);
  // The map moves only when the place changes, not on every render.
  const [pin] = useState({ latitude, longitude });
  return (
    <Card>
      <View style={styles.section}>
        <SectionTitle
          title="Place"
          note={`${latitude.toFixed(5)}, ${longitude.toFixed(5)}`}
        />
        <MapPicker pin={pin} />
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
