// Types for scripts/third-party.mjs, so its test can import it.
export interface Notice { name: string; version: string; license: string; source: string }
export function collectNotices(root: string): Notice[];
export function renderNotices(notices: Notice[]): string;
export function renderLicenseTexts(root: string): string;
