// Project names in file names: downloads (M2-T11) and backups (M5-T08).
// Letters and digits of any script, joined by single hyphens; accents are dropped where they
// decompose ("Ä" becomes "a").
export function slugify(name: string): string {
  const slug = name
    .normalize('NFKD')
    .replace(/\p{M}+/gu, '')
    .toLowerCase()
    .replace(/[^\p{L}\p{N}]+/gu, '-')
    .replace(/^-+|-+$/g, '');
  return slug || 'document';
}
