import { useEffect } from "react";

// Runs every interval and when the person comes back to the tab, but
// never while the tab is in the background.
export function useWhileVisible(run: () => void, everyMs: number): void {
  useEffect(() => {
    let timer: ReturnType<typeof setInterval> | undefined;
    const start = () => {
      if (document.visibilityState === "visible") {
        timer = setInterval(run, everyMs);
      }
    };
    const change = () => {
      clearInterval(timer);
      if (document.visibilityState === "visible") {
        run();
      }
      start();
    };
    start();
    document.addEventListener("visibilitychange", change);
    return () => {
      clearInterval(timer);
      document.removeEventListener("visibilitychange", change);
    };
  }, [run, everyMs]);
}
