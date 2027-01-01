import { colors, radius, shadows, spacing } from "@sadaksetu/tokens";
import { useRouter } from "expo-router";
import { useState } from "react";
import { Pressable, StyleSheet, View } from "react-native";
import {
  AppText,
  Button,
  Header,
  Icon,
  Illustration,
  Leaves,
  PhotoCard,
  Screen,
  Tabs,
  type Tab,
} from "../../../components";
import { useUnread } from "../../../inbox/unread";
import { placeholderReports } from "../../../home/placeholderReports";

type FeedTab = "near" | "ward" | "fixed" | "mine";

const FEED_TABS: Tab<FeedTab>[] = [
  { key: "near", label: "Near me", icon: "nearMe" },
  { key: "ward", label: "My ward (12)" },
  { key: "fixed", label: "Fixed recently" },
  { key: "mine", label: "My reports" },
];

export default function HomeScreen() {
  const router = useRouter();
  const hasUnread = useUnread() > 0;
  const [tab, setTab] = useState<FeedTab>("near");

  function selectTab(key: FeedTab) {
    if (key === "mine") {
      router.push("/my-reports");
    } else {
      setTab(key);
    }
  }

  return (
    <Screen
      header={
        <Header
          hasUnread={hasUnread}
          onNotifications={() => router.navigate("/inbox")}
          onProfile={() => router.navigate("/profile")}
        />
      }
    >
      <View style={styles.inset}>
        <Hero />
        <Illustration />
        <ReportAction onPress={() => router.push("/report")} />
      </View>
      <View>
        <Leaves />
        <View style={styles.tabs}>
          <Tabs tabs={FEED_TABS} selected={tab} onSelect={selectTab} />
        </View>
        <SampleNote />
        <View style={styles.cards}>
          {placeholderReports.map(({ supportCount, ...report }) => (
            <PhotoCard
              key={report.reference}
              {...report}
              actions={
                <>
                  {supportCount === undefined ? (
                    <Button
                      style={styles.action}
                      kind="positive"
                      icon="thumbUp"
                      label="Is it fixed?"
                    />
                  ) : (
                    <Button
                      style={styles.action}
                      kind="secondary"
                      icon="howToReg"
                      label={`I face this too · ${supportCount}`}
                    />
                  )}
                  <Button
                    style={styles.action}
                    kind="secondary"
                    icon="share"
                    label="Share"
                  />
                </>
              }
            />
          ))}
        </View>
        <CityFooter />
      </View>
    </Screen>
  );
}

function Hero() {
  return (
    <View style={styles.hero}>
      <View style={styles.kicker}>
        <Icon name="spa" size={14} color="textGreen" />
        <AppText variant="overline" color="textGreen">
          BOULEVARD PROMENADE • सांगली
        </AppText>
        <Icon name="spa" size={14} color="textGreen" />
      </View>
      <AppText
        variant="display"
        color="textDark"
        align="center"
        accessibilityRole="header"
      >
        A cleaner, safer Sangli starts with our streets.
      </AppText>
      <View style={styles.heroNote}>
        <AppText variant="meta" color="textMuted" align="center">
          Official road defect registry & rapid repair dispatch by SMKC.
        </AppText>
      </View>
    </View>
  );
}

function ReportAction({ onPress }: { onPress: () => void }) {
  return (
    <Pressable
      style={styles.report}
      onPress={onPress}
      accessibilityRole="button"
      accessibilityLabel="Report a road defect"
    >
      <View style={styles.reportIcon}>
        <Icon name="camera" size={20} color="textOnGold" />
      </View>
      <View style={styles.reportText}>
        <AppText variant="action" color="onPrimary">
          Report a road defect
        </AppText>
        <AppText variant="caption" color="onPrimaryMuted">
          Instant geo tagged ticket
        </AppText>
      </View>
      <View style={styles.wards}>
        <AppText variant="caption" color="onPrimarySoft">
          SMKC Wards 1–20
        </AppText>
      </View>
    </Pressable>
  );
}

function SampleNote() {
  return (
    <View style={styles.note}>
      <AppText variant="meta" color="textMuted">
        These are sample reports. The list of real ones comes later.
      </AppText>
    </View>
  );
}

function CityFooter() {
  return (
    <View style={styles.footer}>
      <View style={styles.city}>
        <View style={styles.cityIcon}>
          <Icon name="park" size={20} />
        </View>
        <AppText variant="cityName" color="textDark" align="center">
          सांगली-मिरज-कुपवाड शहर महानगरपालिका
        </AppText>
        <AppText variant="meta" color="textMuted" align="center">
          Sangli-Miraj-Kupwad Municipal Corporation
        </AppText>
        <AppText variant="cityNote" color="textGreen" align="center">
          AVENUE PROMENADE & CITIZEN DEFECT REGISTRY 2026
        </AppText>
      </View>
      <Illustration />
    </View>
  );
}

const styles = StyleSheet.create({
  inset: { paddingHorizontal: spacing.md },
  hero: {
    alignItems: "center",
    marginBottom: 4,
    paddingTop: 12,
    paddingBottom: 8,
    paddingHorizontal: spacing.md,
    backgroundColor: colors.greenPale,
    borderRadius: radius.xl,
  },
  kicker: {
    flexDirection: "row",
    alignItems: "center",
    gap: 2,
    marginBottom: 7,
  },
  heroNote: { width: 270, marginTop: 6 },
  report: {
    marginTop: 18,
    minHeight: 76,
    flexDirection: "row",
    alignItems: "center",
    paddingHorizontal: 15,
    backgroundColor: colors.primary,
    borderWidth: 1,
    borderColor: colors.primaryBorder,
    borderRadius: radius.xl,
    boxShadow: shadows.raised,
  },
  reportIcon: {
    width: 36,
    height: 36,
    alignItems: "center",
    justifyContent: "center",
    backgroundColor: colors.gold,
    borderRadius: radius.lg,
  },
  reportText: { flex: 1, gap: 4, paddingHorizontal: 5 },
  wards: {
    height: 34,
    justifyContent: "center",
    paddingHorizontal: 12,
    backgroundColor: colors.primaryRaised,
    borderWidth: 1,
    borderColor: colors.primaryRaisedBorder,
    borderRadius: radius.full,
  },
  tabs: { marginTop: 19 },
  note: { marginTop: 4, marginBottom: 15, marginHorizontal: 27 },
  cards: { gap: spacing.md, paddingHorizontal: spacing.md },
  action: { flex: 1 },
  footer: { gap: 5, marginTop: 23, paddingHorizontal: spacing.md },
  city: {
    alignItems: "center",
    paddingTop: 10,
    paddingBottom: 9,
    paddingHorizontal: spacing.lg,
    backgroundColor: colors.greenPale,
    borderWidth: 1,
    borderColor: colors.greenPaleBorder,
    borderRadius: radius.xl,
  },
  cityIcon: {
    width: 40,
    height: 40,
    alignItems: "center",
    justifyContent: "center",
    marginBottom: 8,
    backgroundColor: colors.surface,
    borderWidth: 1,
    borderColor: colors.greenPaleBorder,
    borderRadius: radius.full,
  },
});
