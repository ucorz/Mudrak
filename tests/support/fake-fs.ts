// An in-memory folder with the parts of the File System Access API the live-folder store uses, so its
// tests run in Node. It fails as browsers do: DOMException names, a TypeError for a name with a slash
// or '..', and no removing a folder that isn't empty without `recursive`. Every write moves a shared
// clock forward a second, so `lastModified` changes as it does on a disk. It can also play what a real
// disk does to a browser: entries Chromium doesn't list (names starting with `~hidden` stand in for
// symbolic links and names it treats as unsafe), a file it can't read (`makeUnreadable`: its size
// and time are there, its bytes aren't) and a folder deleted while it is walked (`vanish`).

let clock = Date.UTC(2026, 11, 9);
const tick = () => (clock += 1000);

const notFound = (name: string) => new DOMException(`${name} wasn't found.`, 'NotFoundError');
const checkName = (name: string) => {
  if (name === '' || name === '.' || name === '..' || name.includes('/') || name.includes('\\')) throw new TypeError(`Name is not allowed: ${name}`);
};
const listed = (name: string) => !name.startsWith('~hidden');

class UnreadableFile extends File {
  override async arrayBuffer(): Promise<ArrayBuffer> { throw new DOMException(`${this.name} can't be read.`, 'NotReadableError'); }
  override async text(): Promise<string> { throw new DOMException(`${this.name} can't be read.`, 'NotReadableError'); }
}

class FakeFile {
  readonly kind = 'file';
  unreadable = false;
  constructor(readonly name: string, public bytes = new Uint8Array(), public lastModified = tick()) {}
  async getFile(): Promise<File> {
    return new (this.unreadable ? UnreadableFile : File)([this.bytes], this.name, { lastModified: this.lastModified });
  }
  async createWritable() {
    const parts: BlobPart[] = [];
    return {
      write: async (data: BlobPart) => { parts.push(data); },
      close: async () => {
        this.bytes = new Uint8Array(await new Blob(parts).arrayBuffer());
        this.lastModified = tick();
      },
      abort: async () => undefined,
    };
  }
  async isSameEntry(other: unknown): Promise<boolean> { return other === this; }
}

class FakeDir {
  readonly kind = 'directory';
  readonly children = new Map<string, FakeFile | FakeDir>();
  gone = false;
  constructor(readonly name: string) {}
  // The entries a listing shows, as they were when it started.
  private listing(): [string, FakeFile | FakeDir][] {
    if (this.gone) throw notFound(this.name);
    return Array.from(this.children).filter(([name]) => listed(name));
  }
  async getDirectoryHandle(name: string, opts: { create?: boolean } = {}): Promise<FakeDir> {
    checkName(name);
    const found = this.children.get(name);
    if (found instanceof FakeDir) return found;
    if (found) throw new DOMException(`${name} is a file.`, 'TypeMismatchError');
    if (!opts.create) throw notFound(name);
    const dir = new FakeDir(name);
    this.children.set(name, dir);
    return dir;
  }
  async getFileHandle(name: string, opts: { create?: boolean } = {}): Promise<FakeFile> {
    checkName(name);
    const found = this.children.get(name);
    if (found instanceof FakeFile) return found;
    if (found) throw new DOMException(`${name} is a folder.`, 'TypeMismatchError');
    if (!opts.create) throw notFound(name);
    const file = new FakeFile(name);
    this.children.set(name, file);
    return file;
  }
  async removeEntry(name: string, opts: { recursive?: boolean } = {}): Promise<void> {
    checkName(name);
    const found = this.children.get(name);
    if (!found) throw notFound(name);
    if (found instanceof FakeDir && found.children.size > 0 && !opts.recursive) throw new DOMException(`${name} isn't empty.`, 'InvalidModificationError');
    this.children.delete(name);
  }
  async *entries(): AsyncGenerator<[string, FakeFile | FakeDir]> { for (const entry of this.listing()) yield entry; }
  async *keys(): AsyncGenerator<string> { for (const [name] of this.listing()) yield name; }
  async *values(): AsyncGenerator<FakeFile | FakeDir> { for (const [, child] of this.listing()) yield child; }
  async isSameEntry(other: unknown): Promise<boolean> { return other === this; }
}

export function fakeRoot(name = 'project'): FileSystemDirectoryHandle {
  return new FakeDir(name) as unknown as FileSystemDirectoryHandle;
}

async function parentOf(root: FileSystemDirectoryHandle, path: string, create: boolean): Promise<{ dir: FileSystemDirectoryHandle; name: string }> {
  const segments = path.split('/');
  let dir = root;
  for (const segment of segments.slice(0, -1)) dir = await dir.getDirectoryHandle(segment, { create });
  return { dir, name: segments[segments.length - 1] };
}

// Writes a file as another program would, folders included.
export async function putFile(root: FileSystemDirectoryHandle, path: string, content: string | Uint8Array): Promise<void> {
  const { dir, name } = await parentOf(root, path, true);
  const writable = await (await dir.getFileHandle(name, { create: true })).createWritable();
  await writable.write(typeof content === 'string' ? content : new Blob([content as Uint8Array<ArrayBuffer>]));
  await writable.close();
}

// A file whose size and time can be read but not its bytes (permissions, a cloud placeholder offline).
export async function makeUnreadable(root: FileSystemDirectoryHandle, path: string): Promise<void> {
  const { dir, name } = await parentOf(root, path, false);
  ((await dir.getFileHandle(name)) as unknown as FakeFile).unreadable = true;
}

// A folder that is still listed by its parent but deleted by the time it is entered.
export async function vanish(root: FileSystemDirectoryHandle, path: string): Promise<void> {
  const { dir, name } = await parentOf(root, path, false);
  ((await dir.getDirectoryHandle(name)) as unknown as FakeDir).gone = true;
}

// The file's text, or undefined when it isn't there.
export async function readText(root: FileSystemDirectoryHandle, path: string): Promise<string | undefined> {
  try {
    const { dir, name } = await parentOf(root, path, false);
    return await (await (await dir.getFileHandle(name)).getFile()).text();
  } catch {
    return undefined;
  }
}

// Every file on the fake disk, sorted.
export async function listPaths(root: FileSystemDirectoryHandle, prefix = ''): Promise<string[]> {
  const out: string[] = [];
  for await (const [name, handle] of root.entries()) {
    const path = `${prefix}${name}`;
    if (handle.kind === 'directory') out.push(...(await listPaths(handle, `${path}/`)));
    else out.push(path);
  }
  return out.sort();
}
