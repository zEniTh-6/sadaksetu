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

jest.mock("expo-file-system", () => {
  const files = new Map<string, string>();
  return {
    Paths: { cache: "cache" },
    Directory: class {
      path: string;
      constructor(...parts: string[]) {
        this.path = parts.join("/");
      }
      create() {}
      delete() {
        files.clear();
      }
    },
    File: class extends Blob {
      path: string;
      constructor(folder: { path: string } | string, name = "") {
        super(["photo"]);
        this.path = typeof folder === "string" ? folder : folder.path + name;
      }
      write(text: string) {
        files.set(this.path, text);
      }
      async text() {
        const text = files.get(this.path);
        if (text === undefined) {
          throw new Error("No such file");
        }
        return text;
      }
    },
  };
});
