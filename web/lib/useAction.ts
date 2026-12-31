import { useCallback, useRef, useState } from "react";
import { ApiError, errorMessage } from "./api";

export interface ActionError {
  message: string;
  code?: string;
  // The report changed since this page loaded it.
  isOutdated: boolean;
}

// Runs one request at a time. The ref stops the second click of a double click,
// which comes before React has disabled the button.
export function useAction() {
  const isRunning = useRef(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<ActionError>();

  const run = useCallback(async (action: () => Promise<void>) => {
    if (isRunning.current) {
      return;
    }
    isRunning.current = true;
    setBusy(true);
    setError(undefined);
    try {
      await action();
    } catch (failure) {
      setError({
        message: errorMessage(failure),
        code: failure instanceof ApiError ? failure.code : undefined,
        isOutdated:
          failure instanceof ApiError && [404, 409].includes(failure.status),
      });
    } finally {
      isRunning.current = false;
      setBusy(false);
    }
  }, []);

  return { busy, error, run };
}
