import { spacing } from "@sadaksetu/tokens";
import { StyleSheet, View } from "react-native";
import type { RepairFlag, RepairPhoto, Visit } from "../api/visits";
import {
  AppText,
  Card,
  FlagChip,
  IssueImage,
  Message,
  SectionTitle,
} from "../components";
import { formatDateTime } from "../lib/dates";
import { FINDINGS } from "./visit";

interface Props {
  visit: Visit;
  // What an uncertain place means for the Admin.
  placeNote: string;
}

export function SiteVisit({ visit, placeNote }: Props) {
  return (
    <Card>
      <View style={styles.section}>
        <SectionTitle
          title={visit.isOwn ? "Your site photo" : "Site photo"}
          note={visit.isOwn ? undefined : visit.officer}
        />
        <Photos photos={visit.photos} name="Site photo" />
        <Flags flags={visit.flags} />
        {visit.finding && (
          <AppText variant="labelStrong">{FINDINGS[visit.finding]}</AppText>
        )}
        {(visit.isFarAway || visit.isLocationMissing) && (
          <Message
            kind="info"
            icon="locationOn"
            title={
              visit.isFarAway
                ? "A photo was taken far from the reported place"
                : "A photo has no location"
            }
            message={placeNote}
          />
        )}
      </View>
    </Card>
  );
}

export function Flags({ flags }: { flags: RepairFlag[] }) {
  return flags.map(({ id, type, reason }) => (
    <View key={id} style={styles.flag}>
      <FlagChip flag={type} />
      <AppText variant="meta">{reason}</AppText>
    </View>
  ));
}

export function Photos({
  photos,
  name,
}: {
  photos: RepairPhoto[];
  name: string;
}) {
  return photos.map(({ id, photoUrl, capturedAt, distanceM }, index) => (
    <View key={id} style={styles.flag}>
      <IssueImage
        path={photoUrl}
        description={photos.length > 1 ? `${name} ${index + 1}` : name}
        height={220}
      />
      <AppText variant="meta" color="textMuted">
        {`Taken ${formatDateTime(capturedAt)}, ${
          distanceM === null
            ? "no location"
            : `${distanceM} m from the reported place`
        }`}
      </AppText>
    </View>
  ));
}

const styles = StyleSheet.create({
  section: { gap: spacing.sm },
  flag: { gap: spacing.xxs },
});
