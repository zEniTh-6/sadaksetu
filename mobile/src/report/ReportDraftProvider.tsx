import { randomUUID } from "expo-crypto";
import {
  createContext,
  useCallback,
  useContext,
  useMemo,
  useState,
  type ReactNode,
} from "react";
import { findItem } from "../offline/queue";
import {
  draftFrom,
  startDraft,
  withPhoneLocation,
  type Coordinates,
  type ReportDraft,
  type ReportPhoto,
} from "./draft";
import { findPhoneLocation, PATIENT_WAIT_MS } from "./phoneLocation";

interface ReportDraftContext {
  draft: ReportDraft;
  setPhoto: (photo: ReportPhoto | undefined) => void;
  setPin: (pin: Coordinates | undefined) => void;
  setDescription: (description: string) => void;
  updatePhoneLocation: () => Promise<void>;
}

const Context = createContext<ReportDraftContext | null>(null);

// Wraps the four steps, so a draft and its request id last as long as the
// person is in them.
export function ReportDraftProvider({
  from,
  children,
}: {
  // An item that waits on the phone, to change it.
  from?: string;
  children: ReactNode;
}) {
  const [draft, setDraft] = useState(() => {
    const item = findItem(from);
    return item ? draftFrom(randomUUID(), item) : startDraft(randomUUID());
  });

  const updatePhoneLocation = useCallback(async () => {
    setDraft((before) => withPhoneLocation(before, { state: "finding" }));
    const location = await findPhoneLocation(PATIENT_WAIT_MS);
    setDraft((before) => withPhoneLocation(before, location));
  }, []);

  const value = useMemo(
    () => ({
      draft,
      setPhoto: (photo: ReportPhoto | undefined) =>
        setDraft((before) => ({ ...before, photo })),
      setPin: (pin: Coordinates | undefined) =>
        setDraft((before) => ({ ...before, pin })),
      setDescription: (description: string) =>
        setDraft((before) => ({ ...before, description })),
      updatePhoneLocation,
    }),
    [draft, updatePhoneLocation],
  );
  return <Context.Provider value={value}>{children}</Context.Provider>;
}

export function useReportDraft(): ReportDraftContext {
  const context = useContext(Context);
  if (!context) {
    throw new Error("Use this inside the report steps");
  }
  return context;
}
