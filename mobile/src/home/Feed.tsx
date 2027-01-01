import { spacing } from "@sadaksetu/tokens";
import { useRouter } from "expo-router";
import { useCallback, useState } from "react";
import { StyleSheet, View } from "react-native";
import { messageOf } from "../api/client";
import { findFeed, type FeedPage, type FeedTab } from "../api/feed";
import { Button, EmptyState, Message, OfflineBanner } from "../components";
import { loadOrSaved } from "../lib/savedCopy";
import { useLoad } from "../lib/useLoad";
import { findRoughPlace } from "../report/phoneLocation";
import { FeedCard } from "./FeedCard";

const EMPTY: Record<FeedTab, { title: string; message: string }> = {
  near: {
    title: "No open reports",
    message: "Reports appear here when an SMKC Officer has accepted them.",
  },
  ward: {
    title: "No open reports in your ward",
    message: "Reports appear here when an SMKC Officer has accepted them.",
  },
  fixed: {
    title: "Nothing fixed recently",
    message: "Repairs appear here when SMKC has checked and approved them.",
  },
};

export function Feed({ tab }: { tab: FeedTab }) {
  const [pageCount, setPageCount] = useState(1);
  const load = useCallback(async () => {
    const place = await findRoughPlace();
    const feed = await loadOrSaved(tab, () => findFeed(tab, pageCount, place));
    return { ...feed, hasPlace: place !== undefined };
  }, [tab, pageCount]);
  const { data: loaded, error, isLoading, reload } = useLoad(load);

  if (!loaded) {
    return (
      <View style={styles.list}>
        {isLoading ? (
          <EmptyState kind="loading" title="Loading reports" />
        ) : (
          <EmptyState
            kind="error"
            title="The reports could not be loaded"
            message={messageOf(error)}
            actionLabel="Try again"
            onAction={reload}
          />
        )}
      </View>
    );
  }
  const { data: feed, savedAt, hasPlace } = loaded;
  return (
    <View style={styles.list}>
      {savedAt && (
        <OfflineBanner queuedReports={0} savedAt={savedAt} onRetry={reload} />
      )}
      {error !== undefined && (
        <Message
          title="The list could not be updated"
          message={messageOf(error)}
          actionLabel="Try again"
          onAction={reload}
        />
      )}
      {tab === "near" && !hasPlace && !savedAt && (
        <Message
          kind="info"
          icon="myLocation"
          title="Newest first"
          message="Allow SadakSetu to use your location to see what is near you."
        />
      )}
      {feed.issues.map((issue) => (
        <FeedCard key={issue.id} issue={issue} onChanged={reload} />
      ))}
      {feed.issues.length === 0 && <NoIssues tab={tab} ward={feed.ward} />}
      {!savedAt && feed.issues.length < feed.total && (
        <Button
          kind="secondary"
          label="Show more"
          loading={isLoading}
          onPress={() => setPageCount(pageCount + 1)}
        />
      )}
    </View>
  );
}

function NoIssues({ tab, ward }: { tab: FeedTab; ward: FeedPage["ward"] }) {
  const router = useRouter();
  if (ward?.wards.length === 0) {
    return (
      <EmptyState
        icon="explore"
        title="Wards are not available yet"
        message="This list starts when SMKC has shared the boundaries of its wards."
      />
    );
  }
  if (ward?.wardNumber === null) {
    return (
      <EmptyState
        icon="explore"
        title="Choose your ward"
        message="Then you see the open reports in it here."
        actionLabel="Choose ward"
        onAction={() => router.push("/ward")}
      />
    );
  }
  return <EmptyState {...EMPTY[tab]} />;
}

const styles = StyleSheet.create({
  list: { gap: spacing.md, paddingHorizontal: spacing.md },
});
