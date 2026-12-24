const K = new Uint32Array(64), H = new Uint32Array(8);
for (let n = 2, found = 0; found < 64; n++) {
  let prime = true;
  for (let d = 2; d * d <= n; d++) if (n % d === 0) { prime = false; break; }
  if (!prime) continue;
  if (found < 8) H[found] = (Math.sqrt(n) % 1) * 2 ** 32;
  K[found++] = (Math.cbrt(n) % 1) * 2 ** 32;
}
const turn = (x: number, n: number) => (x >>> n) | (x << (32 - n));

export function sha256(data: Uint8Array): Uint8Array {
  const padded = new Uint8Array(((data.length + 72) >> 6) << 6), view = new DataView(padded.buffer);
  padded.set(data);
  padded[data.length] = 0x80;
  view.setUint32(padded.length - 8, Math.floor(data.length / 2 ** 29));
  view.setUint32(padded.length - 4, data.length << 3);
  const h = H.slice(), w = new Uint32Array(64);
  for (let block = 0; block < padded.length; block += 64) {
    for (let i = 0; i < 16; i++) w[i] = view.getUint32(block + i * 4);
    for (let i = 16; i < 64; i++) {
      const a = w[i - 15], b = w[i - 2];
      w[i] = w[i - 16] + (turn(a, 7) ^ turn(a, 18) ^ (a >>> 3)) + w[i - 7] + (turn(b, 17) ^ turn(b, 19) ^ (b >>> 10));
    }
    const s = h.slice();
    for (let i = 0; i < 64; i++) {
      const one = (s[7] + (turn(s[4], 6) ^ turn(s[4], 11) ^ turn(s[4], 25)) + ((s[4] & s[5]) ^ (~s[4] & s[6])) + K[i] + w[i]) | 0;
      const two = ((turn(s[0], 2) ^ turn(s[0], 13) ^ turn(s[0], 22)) + ((s[0] & s[1]) ^ (s[0] & s[2]) ^ (s[1] & s[2]))) | 0;
      s.copyWithin(1, 0, 7);
      s[4] += one;
      s[0] = one + two;
    }
    for (let i = 0; i < 8; i++) h[i] += s[i];
  }
  const out = new Uint8Array(32), result = new DataView(out.buffer);
  h.forEach((value, i) => result.setUint32(i * 4, value));
  return out;
}

const bytes = (value: string | Uint8Array) => (typeof value === "string" ? new TextEncoder().encode(value) : value);
const join = (parts: Uint8Array[]) => Uint8Array.from(parts.flatMap((part) => [...part]));
const hex = (value: Uint8Array) => Array.from(value, (byte) => byte.toString(16).padStart(2, "0")).join("");

function digester(finish: (data: Uint8Array) => Uint8Array) {
  const parts: Uint8Array[] = [];
  const api = {
    update(value: string | Uint8Array) { parts.push(bytes(value)); return api; },
    digest(encoding?: "hex") { const out = finish(join(parts)); return encoding === "hex" ? hex(out) : out; },
  };
  return api;
}
function only(algorithm: string) { if (algorithm !== "sha256") throw new Error(`Unsupported hash: ${algorithm}`); }
export function createHash(algorithm: string) { only(algorithm); return digester(sha256); }
export function createHmac(algorithm: string, secret: string | Uint8Array) {
  only(algorithm);
  const key = new Uint8Array(64), raw = bytes(secret);
  key.set(raw.length > 64 ? sha256(raw) : raw);
  const pad = (mask: number) => key.map((byte) => byte ^ mask);
  return digester((data) => sha256(join([pad(0x5c), sha256(join([pad(0x36), data]))])));
}
export function timingSafeEqual(a: Uint8Array, b: Uint8Array) {
  if (a.length !== b.length) throw new RangeError("Input buffers must have the same byte length");
  return a.reduce((difference, byte, i) => difference | (byte ^ b[i]), 0) === 0;
}
export const randomUUID = () => crypto.randomUUID();
export const randomBytes = (size: number) => {
  const value = crypto.getRandomValues(new Uint8Array(size));
  return Object.assign(value, { toString: () => hex(value) });
};
