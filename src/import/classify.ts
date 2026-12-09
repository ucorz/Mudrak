import { LIMITS, TEXT_EXT } from '../core/constants';
import { extname } from '../core/paths';

// Text or binary for an imported file (spec §7.2 step 6). Text opens in the editor, so it must be
// valid UTF-8 without NUL bytes and small enough to edit. An extension outside TEXT_EXT is trusted
// only after sniffing, and only up to LIMITS.textSniffMaxBytes.
const TEXT: readonly string[] = TEXT_EXT;

export function classifyFile(path: string, bytes: Uint8Array): 'text' | 'binary' {
  const known = TEXT.includes(extname(path));
  if (!known && bytes.byteLength > LIMITS.textSniffMaxBytes) return 'binary';
  if (bytes.byteLength > LIMITS.maxEditableTextBytes) return 'binary';
  if (bytes.includes(0)) return 'binary';
  try {
    new TextDecoder('utf-8', { fatal: true }).decode(bytes);
    return 'text';
  } catch {
    return 'binary';
  }
}
