import { useFocusEffect } from "expo-router";
import { useCallback, useRef, useState } from "react";

interface Loaded<T> {
  data?: T;
  error?: unknown;
  isLoading: boolean;
}

// Loads when the screen opens and again when the person comes back to it.
// "load" has to keep the same identity between renders.
export function useLoad<T>(load: () => Promise<T>) {
  const [state, setState] = useState<Loaded<T>>({ isLoading: true });
  const latest = useRef(0);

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
    }, [reload]),
  );

  return { ...state, reload };
}
