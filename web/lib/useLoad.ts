import { useCallback, useEffect, useState } from "react";
import { errorMessage } from "./api";

interface Result<T> {
  load: () => Promise<T>;
  data?: T;
  error?: string;
}

// Pass a function that only changes when something else has to be loaded.
export function useLoad<T>(load: () => Promise<T>) {
  const [result, setResult] = useState<Result<T>>();
  const [attempt, setAttempt] = useState(0);

  useEffect(() => {
    let isCurrent = true;
    load().then(
      (data) => isCurrent && setResult({ load, data }),
      (error) =>
        isCurrent &&
        setResult((before) =>
          before?.load === load && before.data !== undefined
            ? before
            : { load, error: errorMessage(error) },
        ),
    );
    return () => {
      isCurrent = false;
    };
  }, [load, attempt]);

  // Keeps what is on the page until the new data is there.
  const refresh = useCallback(() => setAttempt((value) => value + 1), []);
  const reload = useCallback(() => {
    setResult(undefined);
    refresh();
  }, [refresh]);
  const setData = useCallback((data: T) => setResult({ load, data }), [load]);
  const current = result?.load === load ? result : undefined;
  return {
    data: current?.data,
    error: current?.error,
    reload,
    refresh,
    setData,
  };
}
