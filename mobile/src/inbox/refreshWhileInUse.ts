import { AppState } from "react-native";

const REFRESH_EVERY_MS = 60_000;

// Runs every minute and when the person comes back to the app, but never while
// the app is in the background.
export function refreshWhileInUse(run: () => void): () => void {
  let timer: ReturnType<typeof setInterval> | undefined;
  const start = () => {
    clearInterval(timer);
    timer = setInterval(run, REFRESH_EVERY_MS);
  };
  if (AppState.currentState === "active") {
    start();
  }
  const subscription = AppState.addEventListener("change", (state) => {
    if (state === "active") {
      run();
      start();
    } else {
      clearInterval(timer);
    }
  });
  return () => {
    clearInterval(timer);
    subscription.remove();
  };
}
