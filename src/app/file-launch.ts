// Opening .typ and .zip files from the operating system (spec §7.2, M4-T10), through the manifest's
// `file_handlers` and the File Handling API's launchQueue, where the installed app has them (Chromium
// on desktop). Ported from gati-chitra's file-launch: the same queue, here passing every launched
// file on. A file that can't be read is skipped.

export interface LaunchFileHandle { getFile(): Promise<File> }
export interface LaunchParams { files: readonly LaunchFileHandle[] }
export interface LaunchQueue { setConsumer(consumer: (params: LaunchParams) => void | Promise<void>): void }

export function routeLaunchedFile(name: string): 'typ' | 'zip' | 'ignore' {
  const lower = name.toLowerCase();
  if (lower.endsWith('.typ') && lower.length > 4) return 'typ';
  if (lower.endsWith('.zip') && lower.length > 4) return 'zip';
  return 'ignore';
}

// Chromium has sent a window's last launch again whenever the window reloads (a blink-dev PSA of
// February 2026 proposes to stop; which version does isn't known). A launched file opens by reloading
// into its new project, so without a record it would be imported again at every reload. The record is
// the window's own (sessionStorage), and a launch from the OS opens a new window (the manifest asks for
// no other `launch_handler`), so the same files arriving here again can only be a resend.
export type LaunchRecord = Pick<Storage, 'getItem' | 'setItem'>;
const HANDLED_KEY = 'mudrak:launched';

function launchKey(files: File[]): string {
  return JSON.stringify(files.map(f => [f.name, f.size, f.lastModified]));
}

// The record is only a guard: storage that refuses (blocked, or full) lets the launch through.
function alreadyHandled(handled: LaunchRecord | null | undefined, key: string): boolean {
  try {
    if (handled?.getItem(HANDLED_KEY) === key) return true;
    handled?.setItem(HANDLED_KEY, key);
  } catch {
    return false;
  }
  return false;
}

export function setupFileLaunch(env: { launchQueue?: LaunchQueue; onFiles(files: File[]): void; handled?: LaunchRecord | null }): void {
  env.launchQueue?.setConsumer(async params => {
    const files = await Promise.all((params.files ?? []).map(handle => handle.getFile().catch(() => null)));
    const read = files.filter((f): f is File => f !== null);
    if (read.length > 0 && !alreadyHandled(env.handled, launchKey(read))) env.onFiles(read);
  });
}
