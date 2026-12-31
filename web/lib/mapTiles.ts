export interface MapTiles {
  url: string;
  attribution: string;
}

export const DEFAULT_MAP_TILES: MapTiles = {
  url: "https://tile.openstreetmap.org/{z}/{x}/{y}.png",
  attribution: "© OpenStreetMap contributors",
};
