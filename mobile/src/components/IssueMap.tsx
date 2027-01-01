import { colors, radius } from "@sadaksetu/tokens";
import { useEffect, useRef, useState } from "react";
import { StyleSheet, View } from "react-native";
import type { WebView } from "react-native-webview";
import type { MapArea, Pin } from "../api/feed";
import { issueMapPage } from "../map/mapPage";
import {
  goToScript,
  showPhoneScript,
  showPinsScript,
  type MapMessage,
} from "../map/messages";
import type { PhoneLocation } from "../report/draft";
import { MapView } from "./MapView";

interface Props {
  pins: Pin[];
  selectedId?: number;
  // The map moves here every time it changes.
  phoneLocation?: PhoneLocation;
  onArea: (area: MapArea) => void;
  onSelect: (id: number) => void;
  onTilesFailed: () => void;
}

export function IssueMap({
  pins,
  selectedId,
  phoneLocation,
  onArea,
  onSelect,
  onTilesFailed,
}: Props) {
  const webView = useRef<WebView<object>>(null);
  const [isReady, setReady] = useState(false);

  useEffect(() => {
    if (isReady) {
      webView.current?.injectJavaScript(showPinsScript(pins, selectedId));
    }
  }, [isReady, pins, selectedId]);

  useEffect(() => {
    if (isReady && phoneLocation?.state === "found") {
      webView.current?.injectJavaScript(showPhoneScript(phoneLocation));
      webView.current?.injectJavaScript(goToScript(phoneLocation));
    }
  }, [isReady, phoneLocation]);

  function handleMessage(message: MapMessage) {
    if (message.type === "ready") {
      setReady(true);
    } else if (message.type === "tilesFailed") {
      onTilesFailed();
    } else if (message.type === "issue") {
      onSelect(message.id);
    } else if (message.type === "area") {
      const { minLat, minLng, maxLat, maxLng } = message;
      onArea({ minLat, minLng, maxLat, maxLng });
    }
  }

  return (
    <View style={styles.frame} accessibilityLabel="Map with reported potholes">
      <MapView ref={webView} page={issueMapPage} onMessage={handleMessage} />
    </View>
  );
}

const styles = StyleSheet.create({
  frame: {
    flex: 1,
    minHeight: 160,
    overflow: "hidden",
    backgroundColor: colors.greenPale,
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: radius.xl,
  },
});
