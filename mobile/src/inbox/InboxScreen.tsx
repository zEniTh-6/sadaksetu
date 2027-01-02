import { spacing } from "@sadaksetu/tokens";
import { useFocusEffect, useRouter } from "expo-router";
import { useCallback, useState } from "react";
import { StyleSheet, View } from "react-native";
import { messageOf } from "../api/client";
import {
  findInbox,
  markAllRead,
  markRead,
  type Notification,
  type Show,
} from "../api/notifications";
import {
  Button,
  EmptyState,
  Header,
  InboxRow,
  Message,
  OfflineBanner,
  Screen,
  SectionTitle,
  Tabs,
} from "../components";
import { formatDay } from "../lib/dates";
import { loadOrSaved } from "../lib/savedCopy";
import { useLoad } from "../lib/useLoad";
import { useSession } from "../session/session";
import { inboxEntry } from "./entry";
import { refreshWhileInUse } from "./refreshWhileInUse";
import { setUnread, useUnread } from "./unread";

export function InboxScreen() {
  const router = useRouter();
  const role = useSession()?.user.role;
  const unread = useUnread();
  const [show, setShow] = useState<Show>("all");
  const [pages, setPages] = useState(1);
  const [isPulled, setIsPulled] = useState(false);
  const [isMarking, setIsMarking] = useState(false);
  const [markError, setMarkError] = useState<unknown>();
  const load = useCallback(async () => {
    const find = () => findInbox(show, pages);
    // Only the first page of all messages is kept for the time without signal.
    const { data: inbox, savedAt } =
      show === "all" && pages === 1
        ? await loadOrSaved("inbox", find)
        : { data: await find(), savedAt: null };
    setUnread(inbox.unread);
    return { ...inbox, show, savedAt };
  }, [show, pages]);
  const { data: loaded, error, isLoading, reload } = useLoad(load);
  useFocusEffect(useCallback(() => refreshWhileInUse(reload), [reload]));

  if (!role) {
    return null;
  }
  // The list of the other tab is not shown while this one loads.
  const data = loaded?.show === show ? loaded : undefined;

  async function pull() {
    setIsPulled(true);
    await reload();
    setIsPulled(false);
  }

  async function readAll(lastId: number) {
    setIsMarking(true);
    setMarkError(undefined);
    try {
      setUnread(await markAllRead(lastId));
      await reload();
    } catch (problem) {
      setMarkError(problem);
    } finally {
      setIsMarking(false);
    }
  }

  async function open(notification: Notification) {
    const { path } = inboxEntry(notification, role!);
    if (path) {
      router.push(path);
    }
    if (!notification.isRead) {
      try {
        setUnread(await markRead(notification.id));
        await reload();
      } catch {
        // It stays unread, and opening it again tries once more.
      }
    }
  }

  const newest = data?.notifications[0];
  return (
    <Screen
      header={<Header />}
      isRefreshing={isPulled}
      onRefresh={() => void pull()}
    >
      <View style={styles.title}>
        <SectionTitle
          title="Inbox"
          note={unread === 0 ? "Nothing unread" : `${unread} unread`}
        />
      </View>
      <Tabs
        tabs={[
          { key: "all", label: "All" },
          { key: "unread", label: "Unread" },
        ]}
        selected={show}
        onSelect={(key) => {
          setShow(key);
          setPages(1);
        }}
      />
      <View style={styles.content}>
        {show === "all" && newest && unread > 0 && (
          <Button
            kind="secondary"
            icon="check"
            label="Mark all read"
            loading={isMarking}
            onPress={() => void readAll(newest.id)}
          />
        )}
        {markError !== undefined && (
          <Message
            title="The messages could not be marked as read"
            message={messageOf(markError)}
          />
        )}
        {data?.savedAt && (
          <OfflineBanner savedAt={data.savedAt} onRetry={reload} />
        )}
        {error !== undefined && data && (
          <Message
            title="The inbox could not be updated"
            message={messageOf(error)}
          />
        )}
        {data?.notifications.map((notification) => {
          const { id, message, isRead, createdAt, issue } = notification;
          const { icon, title, note, path } = inboxEntry(notification, role);
          return (
            <InboxRow
              key={id}
              icon={icon}
              title={title}
              text={[message, note].filter(Boolean).join("\n") || undefined}
              age={formatDay(createdAt)}
              isUnread={!isRead}
              issue={
                issue
                  ? {
                      reference: issue.reference,
                      status: role === "CITIZEN" ? issue.status : undefined,
                      closure: issue.closureType ?? undefined,
                    }
                  : undefined
              }
              opens={path !== undefined}
              onPress={() => void open(notification)}
            />
          );
        })}
        {data && data.notifications.length < data.total && (
          <Button
            kind="secondary"
            label="Show older messages"
            loading={isLoading}
            onPress={() => setPages(pages + 1)}
          />
        )}
        {data && data.notifications.length >= data.total && (
          <EmptyState
            title={
              data.total === 0 && show === "all"
                ? "No messages yet"
                : "All caught up"
            }
            message="You will see it here when something changes."
          />
        )}
        {!data && isLoading && (
          <EmptyState kind="loading" title="Loading your messages" />
        )}
        {!data && !isLoading && (
          <EmptyState
            kind="error"
            title="Your messages could not be loaded"
            message={messageOf(error)}
            actionLabel="Try again"
            onAction={reload}
          />
        )}
      </View>
    </Screen>
  );
}

const styles = StyleSheet.create({
  title: { paddingHorizontal: spacing.md },
  content: {
    gap: spacing.sm,
    paddingTop: spacing.xs,
    paddingHorizontal: spacing.md,
  },
});
