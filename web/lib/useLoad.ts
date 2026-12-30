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
      (error) => isCurrent && setResult({ load, error: errorMessage(error) }),
    );
    return () => {
      isCurrent = false;
    };
  }, [load, attempt]);

  const reload = useCallback(() => {
    setResult(undefined);
    setAttempt((value) => value + 1);
  }, []);
  const setData = useCallback((data: T) => setResult({ load, data }), [load]);
  const current = result?.load === load ? result : undefined;
  return { data: current?.data, error: current?.error, reload, setData };
}
