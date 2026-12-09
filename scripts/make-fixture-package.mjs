// Builds tests/fixtures/packages/preview-hello-0.1.0.tar.gz from tests/fixtures/packages/hello/.
// Deterministic: mtime 0, fixed owner and mode, and Node's gzip writes a zero timestamp, so the
// output is byte-identical on every run.
import { readFileSync, writeFileSync } from 'node:fs';
import { gzipSync } from 'node:zlib';

const dir = new URL('../tests/fixtures/packages/', import.meta.url);
const names = ['typst.toml', 'lib.typ'];

function field(header, offset, text) {
  header.set(Buffer.from(text, 'latin1'), offset);
}

function octal(value, digits) {
  return value.toString(8).padStart(digits, '0');
}

function entry(name, bytes) {
  const header = Buffer.alloc(512);
  field(header, 0, name);
  field(header, 100, '0000644\0');
  field(header, 108, '0000000\0');
  field(header, 116, '0000000\0');
  field(header, 124, `${octal(bytes.length, 11)}\0`);
  field(header, 136, `${octal(0, 11)}\0`);
  field(header, 148, '        ');
  field(header, 156, '0');
  field(header, 257, 'ustar\0');
  field(header, 263, '00');
  let sum = 0;
  for (const byte of header) sum += byte;
  field(header, 148, `${octal(sum, 6)}\0 `);
  const padded = Buffer.alloc(Math.ceil(bytes.length / 512) * 512);
  padded.set(bytes);
  return Buffer.concat([header, padded]);
}

const blocks = names.map(name => entry(name, readFileSync(new URL(`hello/${name}`, dir))));
const tar = Buffer.concat([...blocks, Buffer.alloc(1024)]);
writeFileSync(new URL('preview-hello-0.1.0.tar.gz', dir), gzipSync(tar, { level: 9 }));
