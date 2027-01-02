jest.mock("expo-constants", () => ({
  __esModule: true,
  default: {
    expoConfig: {
      hostUri: "192.168.1.20:8081",
      extra: { mapTileUrl: "https://tiles.test", mapAttribution: "Test" },
    },
  },
}));

jest.mock("expo-secure-store", () => {
  const stored = new Map<string, string>();
  return {
    getItemAsync: async (key: string) => stored.get(key) ?? null,
    setItemAsync: async (key: string, value: string) => {
      stored.set(key, value);
    },
    deleteItemAsync: async (key: string) => {
      stored.delete(key);
    },
  };
});

jest.mock("expo-file-system", () => jest.requireActual("./fakeFiles"));

jest.mock("expo-crypto", () => ({
  randomUUID: jest.requireActual("node:crypto").randomUUID,
}));

// The engine on a phone may not have these, and Node has them.
for (const name of ["toReversed", "toSorted", "toSpliced", "with"]) {
  Reflect.deleteProperty(Array.prototype, name);
}
