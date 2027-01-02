import { spacing } from "@sadaksetu/tokens";
import { StyleSheet, View } from "react-native";
import type { RouteLimits } from "../api/visits";
import { AppText, Button, EmptyState, SectionTitle } from "../components";
import { formatTime } from "../lib/dates";
import { distanceM } from "../lib/geo";
import { RouteStop } from "./RouteStop";
import {
  formatDistance,
  moveStop,
  readRoute,
  skipStop,
  unskipStop,
  type Stop,
} from "./route";
import { useRoute } from "./useRoute";

interface Props {
  // Keeps its identity until the lists are loaded again.
  stops: Stop[];
  limits: RouteLimits;
}

export function DailyRoute({ stops, limits }: Props) {
  const { plan, start, isLocating, change, suggestAgain } = useRoute(
    stops,
    limits,
  );
  if (!plan) {
    return <EmptyState kind="loading" title="Working out the order" />;
  }
  const { route, skipped } = readRoute(plan, stops);

  function distanceTo(index: number): string | undefined {
    if (index > 0) {
      const metres = distanceM(route[index - 1], route[index]);
      return `${formatDistance(metres)} from the visit before`;
    }
    return start && `${formatDistance(distanceM(start, route[0]))} from you`;
  }

  return (
    <>
      {stops.length > 0 && (
        <View style={styles.order}>
          <AppText variant="meta" color="textMuted">
            {plan.isByDistance
              ? `${plan.isChanged ? "Your order" : "Suggested order"}, straight-line distance. Worked out at ${formatTime(plan.orderedAt)}.`
              : `Your location is not known well enough, so the order is by priority and deadline. Worked out at ${formatTime(plan.orderedAt)}.`}
          </AppText>
          <Button
            kind="secondary"
            icon="refresh"
            label="Suggest again"
            loading={isLocating}
            onPress={() => void suggestAgain()}
          />
        </View>
      )}
      {route.map((stop, index) => (
        <RouteStop
          key={stop.key}
          stop={stop}
          position={index + 1}
          distance={distanceTo(index)}
        >
          <View style={styles.actions}>
            <Button
              kind="secondary"
              label="Move up"
              disabled={index === 0}
              onPress={() => change(moveStop(plan, stop.key, -1))}
            />
            <Button
              kind="secondary"
              label="Move down"
              disabled={index === route.length - 1}
              onPress={() => change(moveStop(plan, stop.key, 1))}
            />
            <Button
              kind="secondary"
              label="Skip for today"
              onPress={() => change(skipStop(plan, stop.key))}
            />
          </View>
        </RouteStop>
      ))}
      {stops.length === 0 && (
        <EmptyState
          title="Nothing to visit"
          message="Repairs and reports that need a visit appear here."
        />
      )}
      {skipped.length > 0 && (
        <SectionTitle
          title="Skipped today"
          note="Only in your list. They still wait, and come back tomorrow."
        />
      )}
      {skipped.map((stop) => (
        <RouteStop key={stop.key} stop={stop}>
          <Button
            kind="secondary"
            label="Put back"
            onPress={() => change(unskipStop(plan, stops, stop.key))}
          />
        </RouteStop>
      ))}
    </>
  );
}

const styles = StyleSheet.create({
  order: { gap: spacing.xs },
  actions: { flexDirection: "row", flexWrap: "wrap", gap: spacing.xs },
});
