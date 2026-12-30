// Reads zip files in the browser without loading them whole: a Strava
// export can hold gigabytes of photos when only one small file is needed.

const le = (buf) => new DataView(buf instanceof ArrayBuffer ? buf : buf.buffer, buf.byteOffset || 0, buf.byteLength);
const bytes = async (blob, start, end) => new Uint8Array(await blob.slice(start, end).arrayBuffer());

async function inflate(blob, format) {
  if (typeof DecompressionStream === "undefined") throw new Error("This browser is too old to open zipped files. Update it, or unzip the file first.");
  return new Response(blob.stream().pipeThrough(new DecompressionStream(format))).blob();
}
export const gunzip = (blob) => inflate(blob, "gzip");

// -> [{ name, size, open(): Promise<Blob> }]
export async function listZip(blob) {
  const tailStart = Math.max(0, blob.size - 65557);
  const tail = await bytes(blob, tailStart, blob.size);
  const v = le(tail);
  let e = tail.length - 22;
  while (e >= 0 && v.getUint32(e, true) !== 0x06054b50) e--;
  if (e < 0) throw new Error("That zip file couldn't be opened. Try downloading it again.");
  const count = v.getUint16(e + 10, true);
  const size = v.getUint32(e + 12, true);
  const offset = v.getUint32(e + 16, true);
  if (offset === 0xffffffff || count === 0xffff) throw new Error("That zip file is too big to open here. Unzip it and choose the activity files inside.");
  const dir = await bytes(blob, offset, offset + size);
  const d = le(dir);
  const text = new TextDecoder();
  const out = [];
  for (let p = 0; p + 46 <= dir.length && d.getUint32(p, true) === 0x02014b50;) {
    const method = d.getUint16(p + 10, true);
    const packed = d.getUint32(p + 20, true);
    const n = d.getUint16(p + 28, true), x = d.getUint16(p + 30, true), c = d.getUint16(p + 32, true);
    const at = d.getUint32(p + 42, true);
    const name = text.decode(dir.subarray(p + 46, p + 46 + n));
    if (!name.endsWith("/")) {
      out.push({
        name, size: packed,
        open: async () => {
          const head = le(await bytes(blob, at, at + 30));
          const start = at + 30 + head.getUint16(26, true) + head.getUint16(28, true);
          const data = blob.slice(start, start + packed);
          if (method === 0) return data;
          if (method === 8) return inflate(data, "deflate-raw");
          throw new Error(`Can't unpack ${name}`);
        },
      });
    }
    p += 46 + n + x + c;
  }
  return out;
}
