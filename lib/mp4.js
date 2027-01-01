// The file: an ordinary MP4, one H.264 picture a photo, and after it a box of ours that players skip. In the box the original
// photos and everything needed to build the film again, so it can be added to without ever re-encoding a re-encoded picture.
// [ftyp][moov][mdat][uuid: id(16) + length of the JSON(4) + JSON + blobs one after the other]

const enc = new TextEncoder(), dec = new TextDecoder();
const ID = enc.encode('body-lapse/film1'); // 16 bytes: a uuid box's own name
const VERSION = 1;

const num = (bytes, v) => { const b = new Uint8Array(bytes); for (let i = bytes - 1; i >= 0; i--) { b[i] = v % 256; v = Math.floor(v / 256); } return b; };
const u16 = (v) => num(2, v), u32 = (v) => num(4, v);
const join = (parts) => {
  const out = new Uint8Array(parts.reduce((s, p) => s + p.length, 0));
  let at = 0;
  for (const p of parts) { out.set(p, at); at += p.length; }
  return out;
};
const box = (type, ...parts) => { const body = join(parts); return join([u32(body.length + 8), enc.encode(type), body]); };
const full = (type, flags, ...parts) => box(type, u32(flags), ...parts); // version 0

const MATRIX = [0x10000, 0, 0, 0, 0x10000, 0, 0, 0, 0x40000000].map(u32);
const SCALE = 1000; // one tick = 1 ms

// ISO/IEC 23091-2 codes for what WebCodecs can report.
const PRIMARIES = { bt709: 1, smpte170m: 6, bt470bg: 5 }, TRANSFER = { bt709: 1, smpte170m: 6, 'iec61966-2-1': 13 }, COEFFS = { bt709: 1, smpte170m: 6, bt470bg: 5 };

/** pictures: [{ data, ms }], all key frames. avcC, colour: from the encoder. -> [ftyp + moov + mdat header, ...data] */
export function mux({ width, height, avcC, colour, pictures }) {
  const total = pictures.reduce((s, p) => s + p.ms, 0), bytes = pictures.reduce((s, p) => s + p.data.length, 0);
  const colr = colour?.matrix && COEFFS[colour.matrix] ? [box('colr', enc.encode('nclx'), u16(PRIMARIES[colour.primaries] ?? 2), u16(TRANSFER[colour.transfer] ?? 2),
    u16(COEFFS[colour.matrix]), num(1, colour.fullRange ? 128 : 0))] : [];
  const avc1 = box('avc1', new Uint8Array(6), u16(1), new Uint8Array(16), u16(width), u16(height), u32(0x480000), u32(0x480000), u32(0), u16(1),
    new Uint8Array(32), u16(24), u16(0xffff), box('avcC', avcC), ...colr);
  const ftyp = box('ftyp', enc.encode('isom'), u32(512), enc.encode('isomavc1mp42'));
  const moov = (offset) => box('moov',
    full('mvhd', 0, u32(0), u32(0), u32(SCALE), u32(total), u32(0x10000), u16(0x100), new Uint8Array(10), ...MATRIX, new Uint8Array(24), u32(2)),
    box('trak',
      full('tkhd', 3, u32(0), u32(0), u32(1), u32(0), u32(total), new Uint8Array(16), ...MATRIX, u32(width * 65536), u32(height * 65536)),
      box('mdia',
        full('mdhd', 0, u32(0), u32(0), u32(SCALE), u32(total), u16(0x55c4), u16(0)),
        full('hdlr', 0, u32(0), enc.encode('vide'), new Uint8Array(12), enc.encode('video\0')),
        box('minf',
          full('vmhd', 1, new Uint8Array(8)),
          box('dinf', full('dref', 0, u32(1), full('url ', 1))),
          box('stbl', // no stss: every picture is a key frame
            full('stsd', 0, u32(1), avc1),
            full('stts', 0, u32(pictures.length), ...pictures.flatMap((p) => [u32(1), u32(p.ms)])),
            full('stsc', 0, u32(1), u32(1), u32(pictures.length), u32(1)),
            full('stsz', 0, u32(0), u32(pictures.length), ...pictures.map((p) => u32(p.data.length))),
            full('stco', 0, u32(1), u32(offset)))))));
  const offset = ftyp.length + moov(0).length + 8;
  return [ftyp, moov(offset), u32(bytes + 8), enc.encode('mdat'), ...pictures.map((p) => p.data)];
}

/** What is kept in the box. Blobs are referred to by [offset, length]; `id` is only this phone's database key. */
export function pack({ settings, shots }) {
  const blobs = [];
  let at = 0;
  const put = (blob) => { if (!blob) return null; blobs.push(blob); at += blob.size; return [at - blob.size, blob.size]; };
  const list = shots.map(({ id, blob, ghost, ...rest }) => ({ ...rest, blob: put(blob), ghost: put(ghost) }));
  const json = enc.encode(JSON.stringify({ version: VERSION, settings, shots: list }));
  // Size 1 and 64 bits after the type: the photos of a few years can pass 4 GB.
  return [u32(1), enc.encode('uuid'), num(8, 16 + 16 + 4 + json.length + at), ID, u32(json.length), json, ...blobs];
}

const same = (a, b) => a.length === b.length && a.every((v, i) => v === b[i]);
const read = async (file, from, length) => new Uint8Array(await file.slice(from, from + length).arrayBuffer());
const value = (bytes) => bytes.reduce((s, b) => s * 256 + b, 0);

/** -> { settings, shots }, or null if the file has no box of ours. Jumps from box to box: a large file is never read whole. */
export async function unpack(file) {
  for (let at = 0; at + 8 <= file.size;) {
    const head = await read(file, at, 32);
    let size = value(head.subarray(0, 4)), skip = 8;
    if (size === 1) { size = value(head.subarray(8, 16)); skip = 16; }
    if (size === 0) size = file.size - at;
    if (size < skip) return null; // not an MP4
    if (dec.decode(head.subarray(4, 8)) === 'uuid' && same(head.subarray(skip, skip + 16), ID)) {
      if (at + size > file.size) throw new Error('il file è incompleto');
      const start = at + skip + 16, length = value(await read(file, start, 4));
      const { version, settings, shots } = JSON.parse(dec.decode(await read(file, start + 4, length)));
      if (version > VERSION) throw new Error('il file viene da una versione più nuova');
      const base = start + 4 + length;
      // Copied out of the file: the database must not depend on a file that can be moved or deleted.
      const get = async (range, type) => range && new Blob([await read(file, base + range[0], range[1])], { type });
      const out = [];
      for (const s of shots) out.push({ ...s, blob: await get(s.blob, 'image/jpeg'), ghost: await get(s.ghost, 'image/png') });
      return { settings, shots: out };
    }
    at += size;
  }
  return null;
}
