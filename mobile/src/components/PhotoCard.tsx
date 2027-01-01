import { colors, radius } from "@sadaksetu/tokens";
import type { ColorName, IconName, IssueStatus } from "@sadaksetu/tokens";
import type { ReactNode } from "react";
import { StyleSheet, View } from "react-native";
import { AppText } from "./AppText";
import { Card } from "./Card";
import { Icon } from "./Icon";
import { IssueImage } from "./IssueImage";
import { StatusPill } from "./StatusPill";

export interface CardPhoto {
  // From the API, for a photo that is marked as safe to publish.
  path: string;
  description: string;
  label?: "location" | "before" | "after";
}

interface Props {
  status: IssueStatus;
  isBeingChecked?: boolean;
  age: string;
  // One photo, a before and after pair, or none that may be shown.
  photos: CardPhoto[];
  title: string;
  place: string;
  people: string;
  reference: string;
  update?: { icon: IconName; heading: string; text: string };
  // Less room for the photo, for a card below a map.
  isCompact?: boolean;
  // Two buttons that share the width.
  actions?: ReactNode;
}

export function PhotoCard({
  status,
  isBeingChecked,
  age,
  photos,
  title,
  place,
  people,
  reference,
  update,
  isCompact = false,
  actions,
}: Props) {
  return (
    <Card>
      <View style={styles.top}>
        <StatusPill status={status} isBeingChecked={isBeingChecked} />
        <AppText variant="meta" color="textMuted">
          {age}
        </AppText>
      </View>
      <View style={styles.photos}>
        {photos.map((photo) => (
          <Photo
            key={photo.description}
            {...photo}
            height={isCompact ? 96 : photos.length > 1 ? 144 : 176}
          />
        ))}
        {photos.length === 0 && (
          <View
            style={[styles.photo, styles.noPhoto, isCompact && styles.compact]}
          >
            <Icon name="image" size={28} color="textGreen" />
            <AppText variant="meta" color="textMuted">
              No photo to show yet
            </AppText>
          </View>
        )}
      </View>
      <AppText variant="title" accessibilityRole="header">
        {title}
      </AppText>
      {place !== "" && (
        <View style={styles.meta}>
          <Icon name="locationOn" size={16} color="textGreen" />
          <AppText variant="meta" color="textMuted">
            {place}
          </AppText>
        </View>
      )}
      <View style={styles.meta}>
        <Icon name="group" size={16} color="textGreen" />
        <AppText variant="meta" color="textMuted">
          {people}
        </AppText>
        <View style={styles.separator} />
        <AppText variant="meta" color="textMuted">
          {reference}
        </AppText>
      </View>
      {update && (
        <View style={styles.update}>
          <View style={styles.updateIcon}>
            <Icon name={update.icon} size={16} />
          </View>
          <View style={styles.updateText}>
            <AppText variant="heading" color="textDark">
              {update.heading}
            </AppText>
            <View style={styles.updateBody}>
              <AppText>{update.text}</AppText>
            </View>
          </View>
        </View>
      )}
      {actions && <View style={styles.actions}>{actions}</View>}
    </Card>
  );
}

const LABELS = {
  location: {
    text: "Location recorded",
    background: "photoLabel",
    color: "photoLabelLight",
  },
  before: {
    text: "BEFORE",
    background: "photoLabelLight",
    color: "text",
  },
  after: {
    text: "AFTER",
    background: "photoLabelDark",
    color: "onPrimary",
  },
} satisfies Record<
  string,
  { text: string; background: ColorName; color: ColorName }
>;

function Photo({
  path,
  description,
  label,
  height,
}: CardPhoto & { height: number }) {
  const look = label && LABELS[label];
  return (
    <View style={[styles.photo, { height }]}>
      <IssueImage
        path={path}
        isPublic
        description={description}
        height="100%"
      />
      {look && (
        <View
          style={[
            styles.label,
            label === "location" ? styles.labelBottom : styles.labelTop,
            { backgroundColor: colors[look.background] },
          ]}
        >
          {label === "location" && (
            <Icon name="pinDrop" size={13} color="gold" />
          )}
          <AppText
            variant={label === "location" ? "caption" : "badge"}
            color={look.color}
          >
            {look.text}
          </AppText>
        </View>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  top: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    marginTop: -1,
    marginBottom: 14,
  },
  photos: { flexDirection: "row", gap: 8, marginBottom: 14 },
  photo: {
    flex: 1,
    height: 176,
    borderRadius: radius.lg,
    overflow: "hidden",
    backgroundColor: colors.greenPale,
  },
  compact: { height: 64 },
  noPhoto: { alignItems: "center", justifyContent: "center", gap: 4 },
  label: {
    position: "absolute",
    left: 8,
    height: 28,
    flexDirection: "row",
    alignItems: "center",
    gap: 2,
    paddingHorizontal: 8,
    borderRadius: radius.sm,
  },
  labelTop: { top: 8 },
  labelBottom: { bottom: 8 },
  meta: {
    flexDirection: "row",
    alignItems: "center",
    gap: 1,
    paddingTop: 4,
    marginLeft: -3,
  },
  separator: {
    width: 4,
    height: 4,
    marginHorizontal: 5,
    borderRadius: radius.full,
    backgroundColor: colors.dot,
  },
  update: {
    flexDirection: "row",
    gap: 10,
    marginTop: 13,
    padding: 12,
    paddingTop: 14,
    backgroundColor: colors.surfaceSoft,
    borderWidth: 1,
    borderColor: colors.borderSoft,
    borderRadius: radius.lg,
  },
  updateIcon: {
    width: 24,
    height: 24,
    alignItems: "center",
    justifyContent: "center",
    backgroundColor: colors.greenSoft,
    borderRadius: radius.sm,
  },
  updateText: { flex: 1, gap: 7, paddingTop: 1 },
  // The narrow column is part of the design.
  updateBody: { maxWidth: 146 },
  actions: {
    flexDirection: "row",
    gap: 8,
    marginTop: 10,
    marginBottom: -6,
  },
});
