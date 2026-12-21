/** Minimal ISO-BMFF (MP4) reader: walks the box tree to read duration and picture size. */
export type Probe = { brand: string; duration_s: number; width: number; height: number; tracks: number };

export class ProbeError extends Error {}

const CONTAINERS = new Set(["moov", "trak", "mdia", "minf", "stbl", "edts"]);

type Box = { type: string; start: number; body: number; end: number };

function* boxes(buf: Buffer, from: number, to: number): Generator<Box> {
  let off = from;
  while (off + 8 <= to) {
    let size = buf.readUInt32BE(off);
    const type = buf.toString("latin1", off + 4, off + 8);
    let header = 8;
    if (size === 1) {
      if (off + 16 > to) throw new ProbeError("Truncated box header");
      size = Number(buf.readBigUInt64BE(off + 8));
      header = 16;
    } else if (size === 0) size = to - off;
    if (size < header || off + size > to) throw new ProbeError(`Box ${type} runs past the end of the file`);
    yield { type, start: off, body: off + header, end: off + size };
    off += size;
  }
}

export function probeMp4(buf: Buffer): Probe {
  if (buf.length < 12 || buf.toString("latin1", 4, 8) !== "ftyp") throw new ProbeError("Not an MP4 file (no ftyp box)");
  let brand = "";
  let timescale = 0;
  let duration = 0;
  let width = 0;
  let height = 0;
  let tracks = 0;
  const walk = (from: number, to: number) => {
    for (const b of boxes(buf, from, to)) {
      if (b.type === "ftyp") brand = buf.toString("latin1", b.body, b.body + 4);
      else if (b.type === "mvhd") {
        const v = buf[b.body];
        if (v === 1) { timescale = buf.readUInt32BE(b.body + 20); duration = Number(buf.readBigUInt64BE(b.body + 24)); }
        else { timescale = buf.readUInt32BE(b.body + 12); duration = buf.readUInt32BE(b.body + 16); }
      } else if (b.type === "tkhd") {
        tracks++;
        const w = buf.readUInt32BE(b.end - 8) / 65536;
        const h = buf.readUInt32BE(b.end - 4) / 65536;
        if (!width && w > 0 && h > 0) { width = Math.round(w); height = Math.round(h); }
      }
      if (CONTAINERS.has(b.type)) walk(b.body, b.end);
    }
  };
  walk(0, buf.length);
  if (!timescale) throw new ProbeError("No movie header (moov/mvhd) found");
  if (!width) throw new ProbeError("No video track found");
  const duration_s = duration / timescale;
  if (!(duration_s > 0) || duration_s > 4 * 3600) throw new ProbeError(`Unusable duration: ${duration_s}s`);
  return { brand, duration_s: Math.round(duration_s * 1000) / 1000, width, height, tracks };
}
