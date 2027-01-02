import { spacing } from "@sadaksetu/tokens";
import { useRouter } from "expo-router";
import type { ReactNode } from "react";
import { StyleSheet, View } from "react-native";
import {
  AppText,
  Button,
  Card,
  IssueImage,
  Message,
  PriorityPill,
} from "../components";
import { formatDate, formatDateTime } from "../lib/dates";
import { urgencyText, type Stop, type StopKind } from "./route";

const KINDS: Record<StopKind, string> = {
  REPAIR: "Repair to check",
  REPORT: "Report to check",
  DISPUTE: "Disputed repair",
};

interface Props {
  stop: Stop;
  position?: number;
  distance?: string;
  // Move and skip.
  children?: ReactNode;
}

export function RouteStop({ stop, position, distance, children }: Props) {
  const router = useRouter();
  const urgency = urgencyText(stop);
  const title = [position, KINDS[stop.kind]].filter(Boolean).join(". ");
  return (
    <Card>
      <View style={styles.stop}>
        <View style={styles.row}>
          <IssueImage
            path={stop.thumbnailUrl}
            description=""
            width={88}
            height={88}
          />
          <View style={styles.texts}>
            <AppText variant="labelStrong" color="textDark">
              {title}
            </AppText>
            {urgency && (
              <AppText variant="labelStrong" color="danger">
                {urgency}
              </AppText>
            )}
            {stop.priority && stop.priorityName && (
              <PriorityPill priority={stop.priority} name={stop.priorityName} />
            )}
            <AppText variant="meta" color="textMuted">
              {stop.reference}
            </AppText>
            {distance && <AppText variant="meta">{distance}</AppText>}
          </View>
        </View>
        <AppText numberOfLines={2}>{stop.description}</AppText>
        {stop.reason && <AppText>{stop.reason}</AppText>}
        <AppText variant="meta" color="textMuted">
          {[
            `Waiting since ${formatDateTime(stop.waitingSince)}`,
            stop.deadline && `deadline ${formatDate(stop.deadline)}`,
          ]
            .filter(Boolean)
            .join(", ")}
        </AppText>
        {stop.otherStartedAt && (
          <Message
            kind="info"
            icon="group"
            title="Another Officer has started this visit"
            message={`${formatDateTime(stop.otherStartedAt)}. You can still do it.`}
          />
        )}
        <Button
          kind={stop.isStarted ? "positive" : "secondary"}
          icon="pinDrop"
          label={
            stop.isStarted
              ? `Save what you found, ${stop.reference}`
              : `Open ${stop.reference}`
          }
          onPress={() => router.push(stop.path)}
        />
        {children}
      </View>
    </Card>
  );
}

const styles = StyleSheet.create({
  stop: { gap: spacing.xs },
  row: { flexDirection: "row", gap: spacing.sm },
  texts: { flex: 1, gap: spacing.xxs, alignItems: "flex-start" },
});
