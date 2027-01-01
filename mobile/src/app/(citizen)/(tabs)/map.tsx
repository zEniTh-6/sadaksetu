import { spacing } from "@sadaksetu/tokens";
import { useRouter } from "expo-router";
import { useCallback, useState } from "react";
import { ScrollView, StyleSheet, View } from "react-native";
import { messageOf } from "../../../api/client";
import {
  findFeedIssue,
  findPins,
  type MapArea,
  type Pin,
  type PinList,
} from "../../../api/feed";
import {
  Button,
  EmptyState,
  Header,
  IssueMap,
  Message,
  Screen,
  Tabs,
  type Tab,
} from "../../../components";
import { FeedCard } from "../../../home/FeedCard";
import { useUnread } from "../../../inbox/unread";
import { useLoad } from "../../../lib/useLoad";
import type { PhoneLocation } from "../../../report/draft";
import { findPhoneLocation, roundToList } from "../../../report/phoneLocation";

const LISTS: Tab<PinList>[] = [
  { key: "active", label: "Active" },
  { key: "fixed", label: "Fixed recently", icon: "checkCircle" },
  { key: "mine", label: "My reports" },
];

const NO_PINS: Pin[] = [];

export default function MapScreen() {
  const router = useRouter();
  const hasUnread = useUnread() > 0;
  const [show, setShow] = useState<PinList>("active");
  const [area, setArea] = useState<MapArea>();
  const [selectedId, setSelectedId] = useState<number>();
  const [phone, setPhone] = useState<PhoneLocation>();
  const [haveTilesFailed, setTilesFailed] = useState(false);
  const load = useCallback(
    async () => (area ? { show, ...(await findPins(show, area)) } : undefined),
    [show, area],
  );
  const { data, error, reload } = useLoad(load);
  // While another list loads, the pins of the earlier one are not shown.
  const pins = data?.show === show ? data.pins : NO_PINS;

  function selectList(list: PinList) {
    setShow(list);
    setSelectedId(undefined);
  }

  async function goToPhone() {
    setPhone({ state: "finding" });
    setPhone(await findPhoneLocation());
  }

  return (
    <Screen
      isFixed
      header={
        <Header
          hasUnread={hasUnread}
          onNotifications={() => router.navigate("/inbox")}
          onProfile={() => router.navigate("/profile")}
        />
      }
    >
      <Tabs tabs={LISTS} selected={show} onSelect={selectList} />
      <View style={styles.content}>
        <IssueMap
          pins={pins}
          selectedId={selectedId}
          phoneLocation={phone}
          onArea={setArea}
          onSelect={setSelectedId}
          onTilesFailed={() => setTilesFailed(true)}
        />
        {error !== undefined ? (
          <Message
            title="The reports could not be loaded"
            message={messageOf(error)}
            actionLabel="Try again"
            onAction={reload}
          />
        ) : (
          haveTilesFailed && (
            <Message
              title="Part of the map did not load"
              message="Check your internet connection."
            />
          )
        )}
        {data?.hasMore && (
          <Message
            kind="info"
            icon="explore"
            title="There are more reports here"
            message="Zoom in to see all of them."
          />
        )}
        {selectedId === undefined ? (
          <Button
            kind="secondary"
            icon="myLocation"
            label={
              phone?.state === "denied" || phone?.state === "unavailable"
                ? "Your location was not found. Try again"
                : "Go to my location"
            }
            loading={phone?.state === "finding"}
            onPress={goToPhone}
          />
        ) : (
          <BottomCard
            key={selectedId}
            id={selectedId}
            phone={phone}
            onClose={() => setSelectedId(undefined)}
          />
        )}
      </View>
    </Screen>
  );
}

function BottomCard({
  id,
  phone,
  onClose,
}: {
  id: number;
  phone?: PhoneLocation;
  onClose: () => void;
}) {
  const load = useCallback(
    () =>
      findFeedIssue(
        id,
        phone?.state === "found" ? roundToList(phone) : undefined,
      ),
    [id, phone],
  );
  const { data: issue, error, reload } = useLoad(load);
  return (
    <View style={styles.bottom}>
      <ScrollView style={styles.card}>
        {issue ? (
          <FeedCard isCompact issue={issue} onChanged={reload} />
        ) : error === undefined ? (
          <EmptyState kind="loading" title="Loading the report" />
        ) : (
          <Message
            title="The report could not be loaded"
            message={messageOf(error)}
            actionLabel="Try again"
            onAction={reload}
          />
        )}
      </ScrollView>
      <Button kind="secondary" icon="close" label="Close" onPress={onClose} />
    </View>
  );
}

const styles = StyleSheet.create({
  content: {
    flex: 1,
    gap: spacing.xs,
    paddingTop: spacing.xs,
    paddingHorizontal: spacing.md,
  },
  bottom: { flexShrink: 1, maxHeight: "65%", gap: spacing.xxs },
  card: { flexGrow: 0, flexShrink: 1 },
});
