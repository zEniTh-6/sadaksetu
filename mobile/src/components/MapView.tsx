import { colors } from "@sadaksetu/tokens";
import type { RefObject } from "react";
import { Linking, StyleSheet } from "react-native";
import { WebView } from "react-native-webview";
import { config } from "../config";
import { readMapMessage, type MapMessage } from "../map/messages";

interface Props {
  ref: RefObject<WebView<object> | null>;
  page: string;
  onMessage: (message: MapMessage) => void;
}

export function MapView({ ref, page, onMessage }: Props) {
  return (
    <WebView<object>
      ref={ref}
      style={styles.map}
      originWhitelist={["*"]}
      // The map server refuses requests that do not say where they come from.
      source={{ html: page, baseUrl: config.apiUrl }}
      applicationNameForUserAgent="SadakSetu/0.1"
      onMessage={({ nativeEvent }) => {
        const message = readMapMessage(nativeEvent.data);
        if (message) {
          onMessage(message);
        }
      }}
      onShouldStartLoadWithRequest={({ url }) => {
        const isOwnPage =
          url.startsWith("about:") || url.startsWith(config.apiUrl);
        if (!isOwnPage) {
          Linking.openURL(url);
        }
        return isOwnPage;
      }}
      setSupportMultipleWindows={false}
      overScrollMode="never"
    />
  );
}

const styles = StyleSheet.create({
  map: { flex: 1, backgroundColor: colors.greenPale },
});
