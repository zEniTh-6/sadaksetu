import * as Network from "expo-network";
import { useEffect } from "react";
import { AppState } from "react-native";
import { useSession } from "../session/session";
import { closeQueue, openQueue, sendNow } from "./queue";
import { saveForLater } from "./refresh";

// Sends what waits and saves what is needed without signal: when the app opens,
// when the person comes back to it, and when the connection comes back.
export function useOffline(): void {
  const user = useSession()?.user;
  const userId = user?.id;
  const role = user?.role;
  useEffect(() => {
    if (userId === undefined || role === undefined) {
      return;
    }
    const catchUp = () => {
      sendNow();
      void saveForLater(role);
    };
    void openQueue(userId);
    void saveForLater(role);
    const app = AppState.addEventListener("change", (state) => {
      if (state === "active") {
        catchUp();
      }
    });
    const network = Network.addNetworkStateListener(({ isConnected }) => {
      if (isConnected) {
        catchUp();
      }
    });
    return () => {
      app.remove();
      network.remove();
      closeQueue();
    };
  }, [userId, role]);
}
