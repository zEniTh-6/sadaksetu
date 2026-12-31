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
import {
  forgetActivity,
  hasActivity,
  isIdle,
  isSignOutInOtherTab,
  recordActivity,
} from "@/lib/activity";
import * as api from "@/lib/api";
import type { User } from "@/lib/user";

const CHECK_EVERY_MS = 10_000;
const ACTIVITY = ["pointerdown", "pointermove", "keydown", "wheel"] as const;

export type SessionState =
  | { status: "loading" }
  | { status: "unreachable" }
  | { status: "signedIn"; user: User }
  | { status: "signedOut"; afterIdle: boolean };

interface SessionValue {
  state: SessionState;
  idleMinutes: number;
  signIn: (phone: string, password: string) => Promise<void>;
  signOut: () => Promise<void>;
  retry: () => void;
}

const SessionContext = createContext<SessionValue | null>(null);

export function useSession(): SessionValue {
  const value = useContext(SessionContext);
  if (!value) {
    throw new Error("useSession needs a SessionProvider");
  }
  return value;
}

interface Props {
  idleMinutes: number;
  children: ReactNode;
}

export function SessionProvider({ idleMinutes, children }: Props) {
  const [state, setState] = useState<SessionState>({ status: "loading" });
  const isSignedIn = state.status === "signedIn";

  const leave = useCallback(async (afterIdle: boolean) => {
    forgetActivity();
    setState({ status: "signedOut", afterIdle });
    await api.signOut();
  }, []);

  const restore = useCallback(async () => {
    // Some browsers keep the cookie when they reopen the last tabs, so the time
    // without activity counts here too.
    if (isIdle(idleMinutes)) {
      return leave(hasActivity());
    }
    try {
      const user = await api.restoreSession();
      setState(
        user
          ? { status: "signedIn", user }
          : { status: "signedOut", afterIdle: false },
      );
    } catch {
      setState({ status: "unreachable" });
    }
  }, [idleMinutes, leave]);

  useEffect(() => {
    api.whenSignedOut(() => {
      forgetActivity();
      setState({ status: "signedOut", afterIdle: false });
    });
    // eslint-disable-next-line react-hooks/set-state-in-effect -- the browser's storage can only be read after the first render
    void restore();
  }, [restore]);

  useEffect(() => {
    if (!isSignedIn) {
      return;
    }
    let hasLeft = false;
    const check = () => {
      if (!hasLeft && isIdle(idleMinutes)) {
        hasLeft = true;
        void leave(true);
      }
      return !hasLeft;
    };
    // Checked first, so that the first key after a long break does not count.
    const onActivity = () => {
      if (check()) {
        recordActivity();
      }
    };
    const onStorage = (event: StorageEvent) => {
      if (isSignOutInOtherTab(event)) {
        void leave(false);
      }
    };
    const timer = setInterval(check, CHECK_EVERY_MS);
    ACTIVITY.forEach((name) => window.addEventListener(name, onActivity));
    document.addEventListener("visibilitychange", check);
    window.addEventListener("storage", onStorage);
    return () => {
      clearInterval(timer);
      ACTIVITY.forEach((name) => window.removeEventListener(name, onActivity));
      document.removeEventListener("visibilitychange", check);
      window.removeEventListener("storage", onStorage);
    };
  }, [isSignedIn, idleMinutes, leave]);

  const value = useMemo<SessionValue>(
    () => ({
      state,
      idleMinutes,
      signIn: async (phone, password) => {
        const user = await api.signIn(phone, password);
        recordActivity();
        setState({ status: "signedIn", user });
      },
      signOut: () => leave(false),
      retry: () => {
        setState({ status: "loading" });
        void restore();
      },
    }),
    [state, idleMinutes, leave, restore],
  );
  return (
    <SessionContext.Provider value={value}>{children}</SessionContext.Provider>
  );
}
