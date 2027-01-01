"use client";

import { useCallback, useState } from "react";
import { Button } from "@/components/Button";
import { EmptyState } from "@/components/EmptyState";
import { InboxRow } from "@/components/InboxRow";
import { Pagination } from "@/components/Pagination";
import { SectionTitle } from "@/components/SectionTitle";
import { Tabs } from "@/components/Tabs";
import { formatAge } from "@/lib/format";
import {
  describe,
  getNotifications,
  markAllRead,
  markRead,
  type Show,
} from "@/lib/notifications";
import { useAction } from "@/lib/useAction";
import { useLoad } from "@/lib/useLoad";
import { messages } from "@/messages";
import { useSession } from "@/session/SessionProvider";
import { useRefresh, useUnread } from "@/session/UnreadProvider";
import { ActionFailed } from "../ActionFailed";

const { inbox } = messages;

export function InboxList() {
  const [show, setShow] = useState<Show>("all");
  const [page, setPage] = useState(1);
  const marking = useAction();
  const { state } = useSession();
  const { unread, setUnread } = useUnread();
  const load = useCallback(async () => {
    const result = await getNotifications(show, page);
    setUnread(result.unread);
    return result;
  }, [show, page, setUnread]);
  const { data, error, reload, refresh } = useLoad(load);
  useRefresh(refresh);

  if (state.status !== "signedIn") {
    return null;
  }
  const { role } = state.user;

  const readAll = (lastId: number) =>
    void marking.run(async () => {
      setUnread(await markAllRead(lastId));
      refresh();
    });

  // The page is opened in any case, and the message stays unread if this fails.
  const readOne = (id: number) => void markRead(id).then(setUnread, () => {});

  const newest = page === 1 ? data?.notifications[0] : undefined;
  return (
    <>
      <SectionTitle
        title={inbox.unread(unread)}
        actions={
          show === "all" &&
          newest &&
          unread > 0 && (
            <Button
              label={inbox.markAllRead}
              icon="check"
              kind="secondary"
              loading={marking.busy}
              onClick={() => readAll(newest.id)}
            />
          )
        }
      />
      <Tabs
        label={inbox.show}
        tabs={[
          { key: "all", label: inbox.all },
          { key: "unread", label: inbox.onlyUnread },
        ]}
        selected={show}
        onSelect={(key) => {
          setShow(key);
          setPage(1);
        }}
      />
      {marking.error && (
        <ActionFailed error={marking.error} onReload={reload} />
      )}
      {error && (
        <EmptyState
          kind="error"
          title={inbox.listFailed}
          message={error}
          actionLabel={messages.common.retry}
          onAction={reload}
        />
      )}
      {!data && !error && (
        <EmptyState kind="loading" title={messages.common.loading} />
      )}
      {data?.notifications.map((notification) => {
        const { id, message, isRead, createdAt, issue } = notification;
        return (
          <InboxRow
            key={id}
            {...describe(notification, role)}
            text={message ?? undefined}
            age={formatAge(createdAt)}
            time={createdAt}
            isUnread={!isRead}
            issue={issue ?? undefined}
            onOpen={() => !isRead && readOne(id)}
          />
        );
      })}
      {data && data.notifications.length === 0 && (
        <EmptyState
          title={show === "unread" ? inbox.caughtUp : inbox.empty}
          message={inbox.emptyNote}
        />
      )}
      {data && data.total > data.pageSize && (
        <Pagination
          page={data.page}
          pageSize={data.pageSize}
          total={data.total}
          onChange={setPage}
        />
      )}
    </>
  );
}
