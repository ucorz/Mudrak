// An approximate word count for the status bar (spec §10): every run of letters and digits counts,
// markup included, so `= Title` is one word and `#lorem(2)` is two.
const WORD = /[\p{L}\p{N}]+/gu;

export function countWords(text: string): number {
  return text.match(WORD)?.length ?? 0;
}
