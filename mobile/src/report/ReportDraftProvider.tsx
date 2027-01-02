import { randomUUID } from "expo-crypto";
import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
  type ReactNode,
} from "react";
import { deleteFile, findItem } from "../offline/queue";
import { isQueued } from "../offline/queueFiles";
import {
  MAX_DESCRIPTION,
  draftFrom,
  startDraft,
  withPhoneLocation,
  type Coordinates,
  type ReportDraft,
  type ReportPhoto,
  type VoiceRecording,
} from "./draft";
import { findPhoneLocation, PATIENT_WAIT_MS } from "./phoneLocation";
import { withWrittenText } from "./voice";

interface ReportDraftContext {
  draft: ReportDraft;
  setPhoto: (photo: ReportPhoto | undefined) => void;
  setPin: (pin: Coordinates | undefined) => void;
  setDescription: (description: string) => void;
  setRecording: (recording: VoiceRecording | undefined) => void;
  addWrittenText: (text: string) => void;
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

  // Only the last recording is kept, and none when the person leaves. One that
  // waits to be sent is a copy in the queue.
  const latest = useRef(draft.recording?.uri);
  const setRecording = useCallback((recording: VoiceRecording | undefined) => {
    if (latest.current && !isQueued(latest.current)) {
      deleteFile(latest.current);
    }
    latest.current = recording?.uri;
    setDraft((before) => ({ ...before, recording }));
  }, []);
  useEffect(
    () => () => {
      if (latest.current && !isQueued(latest.current)) {
        deleteFile(latest.current);
      }
    },
    [],
  );

  const value = useMemo(
    () => ({
      draft,
      setPhoto: (photo: ReportPhoto | undefined) =>
        setDraft((before) => ({ ...before, photo })),
      setPin: (pin: Coordinates | undefined) =>
        setDraft((before) => ({ ...before, pin })),
      setDescription: (description: string) =>
        setDraft((before) => ({ ...before, description })),
      setRecording,
      addWrittenText: (text: string) =>
        setDraft((before) => ({
          ...before,
          description: withWrittenText(
            before.description,
            text,
            MAX_DESCRIPTION,
          ),
        })),
      updatePhoneLocation,
    }),
    [draft, setRecording, updatePhoneLocation],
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
