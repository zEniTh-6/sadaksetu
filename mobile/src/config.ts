import Constants from "expo-constants";

const API_PORT = 3000;

interface AppExtra {
  apiUrl?: string;
  mapTileUrl: string;
  mapAttribution: string;
}

const extra = Constants.expoConfig?.extra as AppExtra;

export function findApiUrl(
  configured: string | undefined,
  expoHost: string | undefined,
): string {
  if (configured) {
    return configured.replace(/\/+$/, "");
  }
  const computer = expoHost?.split(":")[0];
  if (!computer) {
    throw new Error("Set API_URL in mobile/.env");
  }
  return `http://${computer}:${API_PORT}`;
}

export const config = {
  apiUrl: findApiUrl(extra.apiUrl, Constants.expoConfig?.hostUri),
  mapTileUrl: extra.mapTileUrl,
  mapAttribution: extra.mapAttribution,
};
