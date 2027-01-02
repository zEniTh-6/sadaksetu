import { colors, radius } from "@sadaksetu/tokens";
import { Image } from "expo-image";
import { useRef } from "react";
import { StyleSheet, View } from "react-native";
import { renewAccessToken } from "../api/client";
import { config } from "../config";
import { savedPhotoUri } from "../lib/savedPhotos";
import { usePhotoVersion } from "../lib/photoVersion";
import { useSession } from "../session/session";

interface Props {
  path: string;
  // A public photo can be taken back, so no copy of it is kept at all.
  isPublic?: boolean;
  description: string;
  width?: number;
  height: number | "100%";
}

export function IssueImage({
  path,
  isPublic = false,
  description,
  width,
  height,
}: Props) {
  const session = useSession();
  const version = usePhotoVersion();
  const hasRenewed = useRef(false);
  const savedUri = isPublic ? undefined : savedPhotoUri(path);

  // The login may have expired since the last request. A new one changes the
  // session, and the image loads again.
  function handleError() {
    if (!hasRenewed.current) {
      hasRenewed.current = true;
      renewAccessToken().catch(() => undefined);
    }
  }

  return (
    <View style={[styles.frame, { width, height }]}>
      {session && (
        <Image
          key={version}
          source={
            savedUri
              ? { uri: savedUri }
              : {
                  uri: config.apiUrl + path,
                  headers: { Authorization: `Bearer ${session.accessToken}` },
                  cacheKey: isPublic
                    ? undefined
                    : `${session.user.id}-${version}${path}`,
                }
          }
          // Reports are private, so their photos are not kept on the phone.
          cachePolicy={isPublic ? "none" : "memory"}
          contentFit="cover"
          style={styles.image}
          accessibilityLabel={description}
          onLoad={() => {
            hasRenewed.current = false;
          }}
          onError={handleError}
        />
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  frame: {
    overflow: "hidden",
    backgroundColor: colors.greenPale,
    borderRadius: radius.lg,
  },
  image: { width: "100%", height: "100%" },
});
