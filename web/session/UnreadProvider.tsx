"use client";

import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useState,
  type ReactNode,
} from "react";
import { isIdle } from "@/lib/activity";
import { getUnreadCount } from "@/lib/notifications";
import { useWhileVisible } from "@/lib/useWhileVisible";
import { useSession } from "./SessionProvider";

const REFRESH_EVERY_MS = 60_000;

interface UnreadValue {
  unread: number;
  setUnread: (unread: number) => void;
}

const UnreadContext = createContext<UnreadValue>({
  unread: 0,
  setUnread: () => {},
});

export function useUnread(): UnreadValue {
  return useContext(UnreadContext);
}

// A refresh is not something the person did, so it never counts as activity,
// and it stops once they have been away long enough to be signed out.
export function useRefresh(refresh: () => void): void {
  const { state, idleMinutes } = useSession();
  const isSignedIn = state.status === "signedIn";
  const run = useCallback(() => {
    if (isSignedIn && !isIdle(idleMinutes)) {
      refresh();
    }
  }, [isSignedIn, idleMinutes, refresh]);
  useWhileVisible(run, REFRESH_EVERY_MS);
}

export function UnreadProvider({ children }: { children: ReactNode }) {
  const { state } = useSession();
  const userId = state.status === "signedIn" ? state.user.id : null;
  const [count, setCount] = useState({ userId, unread: 0 });

  const setUnread = useCallback(
    (unread: number) => setCount({ userId, unread }),
    [userId],
  );
  const refresh = useCallback(() => {
    // The last count stays if the server cannot be reached.
    getUnreadCount().then(setUnread, () => {});
  }, [setUnread]);
  useRefresh(refresh);
  useEffect(() => {
    if (userId !== null) {
      refresh();
    }
  }, [userId, refresh]);

  const unread = count.userId === userId ? count.unread : 0;
  const value = useMemo(() => ({ unread, setUnread }), [unread, setUnread]);
  return (
    <UnreadContext.Provider value={value}>{children}</UnreadContext.Provider>
  );
}
