import { colors, radius } from "@sadaksetu/tokens";
import { useEffect, useRef, useState } from "react";
import { Linking, StyleSheet, View } from "react-native";
import { WebView, type WebViewMessageEvent } from "react-native-webview";
import { config } from "../config";
import { mapPage } from "../map/mapPage";
import {
  FIX_PIN_SCRIPT,
  readMapMessage,
  showPhoneScript,
  showPinScript,
} from "../map/messages";
import type { Coordinates, PhoneLocation } from "../report/draft";

interface Props {
  pin?: Coordinates;
  phoneLocation?: PhoneLocation;
  // Without it, the pin stays where it is and the map cannot be dragged.
  onPin?: (pin: Coordinates) => void;
  onTilesFailed?: () => void;
}

export function MapPicker({ pin, phoneLocation, onPin, onTilesFailed }: Props) {
  const webView = useRef<WebView<object>>(null);
  const [isReady, setReady] = useState(false);
  const isFixed = onPin === undefined;
  const pinFromMap = useRef<Coordinates>(undefined);

  useEffect(() => {
    // The map already shows a pin that was placed on it.
    if (isReady && pin && pin !== pinFromMap.current) {
      webView.current?.injectJavaScript(showPinScript(pin));
      if (isFixed) {
        webView.current?.injectJavaScript(FIX_PIN_SCRIPT);
      }
    }
  }, [isReady, pin, isFixed]);

  useEffect(() => {
    if (isReady && phoneLocation) {
      webView.current?.injectJavaScript(showPhoneScript(phoneLocation));
    }
  }, [isReady, phoneLocation]);

  function handleMessage({ nativeEvent }: WebViewMessageEvent) {
    const message = readMapMessage(nativeEvent.data);
    if (message?.type === "ready") {
      setReady(true);
    } else if (message?.type === "tilesFailed") {
      onTilesFailed?.();
    } else if (message?.type === "pin") {
      const { latitude, longitude } = message;
      pinFromMap.current = { latitude, longitude };
      onPin?.(pinFromMap.current);
    }
  }

  return (
    <View
      style={styles.frame}
      accessibilityLabel={
        isFixed
          ? "Map with the place of the road problem"
          : "Map. Tap a place or drag the pin to the road problem."
      }
    >
      <WebView<object>
        ref={webView}
        style={styles.map}
        originWhitelist={["*"]}
        // The map server refuses requests that do not say where they come from.
        source={{ html: mapPage, baseUrl: config.apiUrl }}
        applicationNameForUserAgent="SadakSetu/0.1"
        onMessage={handleMessage}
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
    </View>
  );
}

const styles = StyleSheet.create({
  frame: {
    flex: 1,
    minHeight: 220,
    overflow: "hidden",
    backgroundColor: colors.greenPale,
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: radius.xl,
  },
  map: { flex: 1, backgroundColor: colors.greenPale },
});
