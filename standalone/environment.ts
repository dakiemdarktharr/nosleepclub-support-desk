// Must be imported first: the server modules read these values.
// Same switches as the public demo without a database or an AI key.
const environment = {
  NODE_ENV: "production",
  AI_PROVIDER: "mock",
  SUPPORT_ACCESS_MODE: "public-demo",
  SUPPORT_STORAGE: "memory-demo",
  APP_REVISION: "one-file preview",
};
Object.assign(globalThis, { process: { env: environment, cwd: () => "" } });

const decoder = new TextDecoder();
class Bytes extends Uint8Array<ArrayBuffer> {
  toString(encoding?: string) {
    return encoding === "hex" ? Array.from(this, (byte) => byte.toString(16).padStart(2, "0")).join("") : decoder.decode(this);
  }
}
/** The two Buffer calls the request reader and cache signatures use. */
Object.assign(globalThis, {
  Buffer: {
    concat(chunks: Uint8Array[]) {
      const all = new Bytes(chunks.reduce((sum, chunk) => sum + chunk.length, 0));
      let at = 0;
      for (const chunk of chunks) { all.set(chunk, at); at += chunk.length; }
      return all;
    },
    from(value: string, encoding?: string) {
      return encoding === "hex" ? new Bytes((value.match(/../g) ?? []).map((pair) => parseInt(pair, 16))) : new Bytes(new TextEncoder().encode(value));
    },
  },
});
