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

export function setupFileLaunch(env: { launchQueue?: LaunchQueue; onFiles(files: File[]): void }): void {
  env.launchQueue?.setConsumer(async params => {
    const files = await Promise.all((params.files ?? []).map(handle => handle.getFile().catch(() => null)));
    const read = files.filter((f): f is File => f !== null);
    if (read.length > 0) env.onFiles(read);
  });
}
