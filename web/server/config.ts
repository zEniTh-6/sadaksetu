import { DEFAULT_MAP_TILES, type MapTiles } from "@/lib/mapTiles";

const DEFAULT_IDLE_MINUTES = 30;

type Env = Record<string, string | undefined>;

// Never from the request: this is the only address the web app sends data to.
export function apiUrl(env: Env = process.env): string {
  const value = env.API_URL ?? "";
  if (!/^https?:\/\//.test(value) || !URL.canParse(value)) {
    throw new Error("Set API_URL to the address of the backend");
  }
  const { origin, pathname } = new URL(value);
  return (origin + pathname).replace(/\/+$/, "");
}

export function sessionIdleMinutes(env: Env = process.env): number {
  const minutes = Number(env.SESSION_IDLE_MINUTES || DEFAULT_IDLE_MINUTES);
  if (!Number.isInteger(minutes) || minutes < 1) {
    throw new Error("SESSION_IDLE_MINUTES must be a whole number from 1");
  }
  return minutes;
}

export function mapTiles(env: Env = process.env): MapTiles {
  return {
    url: env.MAP_TILE_URL || DEFAULT_MAP_TILES.url,
    attribution: env.MAP_ATTRIBUTION || DEFAULT_MAP_TILES.attribution,
  };
}
