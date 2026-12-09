// Project fonts and the optional font packs (spec §6.3). A pack is downloaded only when the user
// asks, from public/font-packs/, and kept in IndexedDB; it is never in the service worker's lists.

export interface FontPack { id: 'cjk-sc' | 'emoji'; name: string; files: { file: string; bytes: number }[] }

export const FONT_PACKS: readonly FontPack[] = [
  { id: 'cjk-sc', name: 'Chinese (Simplified): Noto Sans SC and Noto Serif SC', files: [
    { file: 'NotoSansSC-Regular.otf', bytes: 8331336 }, { file: 'NotoSerifSC-Regular.otf', bytes: 11625800 } ] },
  { id: 'emoji', name: 'Colour emoji: Noto Color Emoji', files: [ { file: 'NotoColorEmoji.ttf', bytes: 10673480 } ] },
];

export const FONT_EXT: readonly string[] = ['ttf', 'otf', 'ttc'];

export function isFontPath(path: string): boolean {
  const name = path.slice(path.lastIndexOf('/') + 1);
  const dot = name.lastIndexOf('.');
  return dot > 0 && FONT_EXT.includes(name.slice(dot + 1).toLowerCase());
}

const byId = (a: { id: string }, b: { id: string }) => (a.id < b.id ? -1 : a.id > b.id ? 1 : 0);

// Names the set of fonts the engine was initialised with: when it changes, the engine starts a new
// compiler, since fonts can only be added when one initialises (engine notes, Fonts).
export function fontKey(projectFonts: { id: string; sha256: string }[], packIds: string[]): string {
  const own = [...projectFonts].sort(byId).map(f => `${f.id}:${f.sha256}`);
  const packs = [...packIds].sort().map(id => `pack:${id}`);
  return [...own, ...packs].join(',');
}

// The id a pack file is stored under (FontEntry.id).
export const packFileId = (packId: string, file: string): string => `${packId}/${file}`;

// The packs whose every file is stored: a download that stopped halfway doesn't count.
export function installedPacks(stored: { id: string }[]): FontPack[] {
  const ids = new Set(stored.map(e => e.id));
  return FONT_PACKS.filter(p => p.files.every(f => ids.has(packFileId(p.id, f.file))));
}
