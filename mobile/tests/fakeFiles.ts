// A small storage in the memory with the parts of expo-file-system that the app
// uses. Photos count by their text.
const files = new Map<string, string>();
const folders = new Set<string>();

export const storage = {
  // How many writes and copies still work before the phone is full.
  space: Infinity,
  names: () => [...files.keys()].sort(),
  put: (uri: string, text = "photo") => files.set(uri, text),
  reset() {
    files.clear();
    folders.clear();
    storage.space = Infinity;
  },
};

function takeSpace(): void {
  if (storage.space <= 0) {
    throw new Error("ENOSPC: no space left on device");
  }
  storage.space--;
}

type Part = string | { uri: string };
const join = (parts: Part[]) =>
  parts.map((part) => (typeof part === "string" ? part : part.uri)).join("/");

export const Paths = { cache: "cache", document: "document" };

export class Directory {
  uri: string;
  constructor(...parts: Part[]) {
    this.uri = join(parts);
  }
  get name() {
    return this.uri.split("/").at(-1)!;
  }
  get exists() {
    return (
      folders.has(this.uri) ||
      [...files.keys()].some((uri) => uri.startsWith(`${this.uri}/`))
    );
  }
  create() {
    folders.add(this.uri);
  }
  delete() {
    for (const all of [files, folders]) {
      for (const uri of [...all.keys()]) {
        if (uri === this.uri || uri.startsWith(`${this.uri}/`)) {
          all.delete(uri);
        }
      }
    }
  }
  list() {
    const names = new Map<string, boolean>();
    for (const uri of [...files.keys(), ...folders]) {
      if (uri.startsWith(`${this.uri}/`)) {
        const [name, ...rest] = uri.slice(this.uri.length + 1).split("/");
        const isFolder = rest.length > 0 || folders.has(`${this.uri}/${name}`);
        names.set(name, isFolder || names.get(name) === true);
      }
    }
    return [...names].map(([name, isFolder]) =>
      isFolder ? new Directory(this, name) : new File(this, name),
    );
  }
}

export class File extends Blob {
  uri: string;
  constructor(...parts: Part[]) {
    super(["photo"]);
    this.uri = join(parts);
  }
  get name() {
    return this.uri.split("/").at(-1)!;
  }
  get exists() {
    return files.has(this.uri);
  }
  get size() {
    return files.get(this.uri)?.length ?? 0;
  }
  async text() {
    const text = files.get(this.uri);
    if (text === undefined) {
      throw new Error("No such file");
    }
    return text;
  }
  async write(text: string) {
    takeSpace();
    files.set(this.uri, text);
  }
  async copy(to: File) {
    takeSpace();
    files.set(to.uri, await this.text());
  }
  async move(to: File) {
    files.set(to.uri, await this.text());
    files.delete(this.uri);
    this.uri = to.uri;
  }
  delete() {
    files.delete(this.uri);
  }
  static async downloadFileAsync(url: string, to: File) {
    const response = await fetch(url);
    if (!response.ok) {
      throw new Error("The download failed");
    }
    files.set(to.uri, url);
    return to;
  }
}
