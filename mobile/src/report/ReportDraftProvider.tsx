import { randomUUID } from "expo-crypto";
import {
  createContext,
  useCallback,
  useContext,
  useMemo,
  useState,
  type ReactNode,
} from "react";
import {
  startDraft,
  withPhoneLocation,
  type Coordinates,
  type ReportDraft,
  type ReportPhoto,
} from "./draft";
import { findPhoneLocation } from "./phoneLocation";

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
export function ReportDraftProvider({ children }: { children: ReactNode }) {
  const [draft, setDraft] = useState(() => startDraft(randomUUID()));

  const updatePhoneLocation = useCallback(async () => {
    setDraft((before) => withPhoneLocation(before, { state: "finding" }));
    const location = await findPhoneLocation();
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
