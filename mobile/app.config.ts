import type { ConfigContext, ExpoConfig } from "expo/config";

const OPEN_STREET_MAP = {
  tileUrl: "https://tile.openstreetmap.org/{z}/{x}/{y}.png",
  attribution:
    '&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a> contributors',
};

export default ({ config }: ConfigContext): ExpoConfig => ({
  ...config,
  name: config.name!,
  slug: config.slug!,
  extra: {
    apiUrl: process.env.API_URL || undefined,
    mapTileUrl: process.env.MAP_TILE_URL || OPEN_STREET_MAP.tileUrl,
    mapAttribution: process.env.MAP_ATTRIBUTION || OPEN_STREET_MAP.attribution,
  },
});
