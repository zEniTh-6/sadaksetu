import { colors, radius } from "@sadaksetu/tokens";
import type { ColorName, IconName, IssueStatus } from "@sadaksetu/tokens";
import type { ReactNode } from "react";
import {
  Image,
  StyleSheet,
  View,
  type ImageSourcePropType,
} from "react-native";
import { AppText } from "./AppText";
import { Card } from "./Card";
import { Icon } from "./Icon";
import { StatusPill } from "./StatusPill";

export interface CardPhoto {
  source: ImageSourcePropType;
  description: string;
  label?: "location" | "before" | "after";
}

interface Props {
  status: IssueStatus;
  age: string;
  // One photo, or a before and after pair.
  photos: CardPhoto[];
  title: string;
  place: string;
  reference: string;
  update?: { icon: IconName; heading: string; text: string };
  // Two buttons that share the width.
  actions?: ReactNode;
}

export function PhotoCard({
  status,
  age,
  photos,
  title,
  place,
  reference,
  update,
  actions,
}: Props) {
  return (
    <Card>
      <View style={styles.top}>
        <StatusPill status={status} />
        <AppText variant="meta" color="textMuted">
          {age}
        </AppText>
      </View>
      <View style={styles.photos}>
        {photos.map((photo) => (
          <Photo key={photo.description} {...photo} pair={photos.length > 1} />
        ))}
      </View>
      <AppText variant="title" accessibilityRole="header">
        {title}
      </AppText>
      <View style={styles.meta}>
        <Icon name="locationOn" size={16} color="textGreen" />
        <AppText variant="meta" color="textMuted">
          {place}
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
  source,
  description,
  label,
  pair,
}: CardPhoto & { pair: boolean }) {
  const look = label && LABELS[label];
  return (
    <View style={[styles.photo, pair && styles.pairPhoto]}>
      <Image
        source={source}
        style={styles.image}
        resizeMode="cover"
        accessibilityLabel={description}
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
  pairPhoto: { height: 144 },
  image: { width: "100%", height: "100%" },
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
