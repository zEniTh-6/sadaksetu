import { useFocusEffect } from "expo-router";
import { useCallback, useRef, useState } from "react";
import { useSentCount } from "../offline/queue";

interface Loaded<T> {
  data?: T;
  error?: unknown;
  isLoading: boolean;
}

// Loads when the screen opens, when the person comes back to it, and after
// something that waited on the phone was sent.
// "load" has to keep the same identity between renders.
export function useLoad<T>(load: () => Promise<T>) {
  const [state, setState] = useState<Loaded<T>>({ isLoading: true });
  const latest = useRef(0);
  const sentCount = useSentCount();

  const reload = useCallback(async () => {
    const run = ++latest.current;
    setState((before) => ({ ...before, isLoading: true }));
    try {
      const data = await load();
      if (run === latest.current) {
        setState({ data, isLoading: false });
      }
    } catch (error) {
      if (run === latest.current) {
        setState((before) => ({ ...before, error, isLoading: false }));
      }
    }
  }, [load]);

  useFocusEffect(
    useCallback(() => {
      reload();
      return () => {
        latest.current++;
      };
      // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [reload, sentCount]),
  );

  return { ...state, reload };
}
