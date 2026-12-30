// A small FIT reader: just the session summaries a watch writes at the end
// of a workout (time, distance, heart rate, climb), not every data point.

const EPOCH = 631065600; // FIT counts seconds from 1989-12-31 UTC
const SESSION = 18;
const SIZES = { 0: 1, 1: 1, 2: 1, 3: 2, 4: 2, 5: 4, 6: 4, 7: 1, 8: 4, 9: 8, 10: 1, 11: 2, 12: 4, 13: 1, 14: 8, 15: 8, 16: 8 };

function number(v, at, base, little) {
  switch (base & 0x1f) {
    case 0: case 2: case 10: case 13: { const n = v.getUint8(at); return n === 0xff ? null : n; }
    case 4: case 11: { const n = v.getUint16(at, little); return n === 0xffff ? null : n; }
    case 6: case 12: { const n = v.getUint32(at, little); return n === 0xffffffff ? null : n; }
    default: return null;
  }
}

// -> [{ sport, subSport, start: Date, seconds, meters, avgHr, climb }]
export function readFit(buffer) {
  const v = new DataView(buffer);
  const sessions = [];
  if (buffer.byteLength < 14) throw new Error("not FIT");
  const headerSize = v.getUint8(0);
  if (String.fromCharCode(v.getUint8(8), v.getUint8(9), v.getUint8(10), v.getUint8(11)) !== ".FIT") throw new Error("not FIT");
  const end = Math.min(buffer.byteLength, headerSize + v.getUint32(4, true));
  const defs = {};
  let p = headerSize;
  while (p < end) {
    const head = v.getUint8(p++);
    if (!(head & 0x80) && head & 0x40) { // definition
      const little = v.getUint8(p + 1) === 0;
      const def = { little, global: v.getUint16(p + 2, little), fields: [], size: 0 };
      const n = v.getUint8(p + 4);
      p += 5;
      for (let i = 0; i < n; i++, p += 3) {
        const f = { num: v.getUint8(p), size: v.getUint8(p + 1), base: v.getUint8(p + 2), at: def.size };
        def.fields.push(f); def.size += f.size;
      }
      if (head & 0x20) { // developer fields: only their size matters
        const m = v.getUint8(p++);
        for (let i = 0; i < m; i++, p += 3) def.size += v.getUint8(p + 1);
      }
      defs[head & 0x0f] = def;
    } else { // data, with either header style
      const def = defs[head & 0x80 ? (head >> 5) & 3 : head & 0x0f];
      if (!def) throw new Error("bad FIT");
      if (p + def.size > end) break; // cut short: keep what was read
      if (def.global === SESSION) {
        const get = (num) => {
          const f = def.fields.find((x) => x.num === num);
          return f && f.size >= (SIZES[f.base & 0x1f] || 1) ? number(v, p + f.at, f.base, def.little) : null;
        };
        const start = get(2);
        sessions.push({
          sport: get(5), subSport: get(6), start: start ? new Date((start + EPOCH) * 1000) : null,
          seconds: (get(8) ?? get(7) ?? 0) / 1000, meters: (get(9) ?? 0) / 100, avgHr: get(16), climb: get(22),
        });
      }
      p += def.size;
    }
  }
  return sessions;
}
