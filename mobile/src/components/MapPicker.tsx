import { colors, radius } from "@sadaksetu/tokens";
import { useEffect, useRef, useState } from "react";
import { StyleSheet, View } from "react-native";
import type { WebView } from "react-native-webview";
import { mapPage } from "../map/mapPage";
import {
  FIX_PIN_SCRIPT,
  lookAtScript,
  showOwnPinScript,
  showPhoneScript,
  showPinScript,
  type MapMessage,
} from "../map/messages";
import type { Coordinates, PhoneLocation } from "../report/draft";
import { MapView } from "./MapView";

interface Props {
  pin?: Coordinates;
  phoneLocation?: PhoneLocation;
  // The part of the map to show while there is no pin.
  lookAt?: Coordinates;
  // To compare a fixed pin with the place of the own new report.
  ownPin?: Coordinates;
  // Without it, the pin stays where it is and the map cannot be dragged.
  onPin?: (pin: Coordinates) => void;
  onTilesFailed?: () => void;
}

export function MapPicker({
  pin,
  phoneLocation,
  lookAt,
  ownPin,
  onPin,
  onTilesFailed,
}: Props) {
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
      if (ownPin) {
        webView.current?.injectJavaScript(showOwnPinScript(ownPin));
      }
    }
  }, [isReady, pin, isFixed, ownPin]);

  useEffect(() => {
    if (isReady && lookAt) {
      webView.current?.injectJavaScript(lookAtScript(lookAt));
    }
  }, [isReady, lookAt]);

  useEffect(() => {
    if (isReady && phoneLocation) {
      webView.current?.injectJavaScript(showPhoneScript(phoneLocation));
    }
  }, [isReady, phoneLocation]);

  function handleMessage(message: MapMessage) {
    if (message.type === "ready") {
      setReady(true);
    } else if (message.type === "tilesFailed") {
      onTilesFailed?.();
    } else if (message.type === "pin") {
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
      <MapView ref={webView} page={mapPage} onMessage={handleMessage} />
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
});
