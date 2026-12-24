import { demoCookie, newDemoToken } from "@/lib/demo-cookie";
import type { SandboxDocument } from "@/lib/demo-sandbox";

/** Runs the real route handlers in the page. Records stay in this tab and are gone when it closes. */
type Context = { params: Promise<never> };
type Handler = (request: Request, context: Context) => Promise<Response>;
const routes = Object.entries(import.meta.glob<Record<string, Handler>>("../src/app/api/**/route.ts", { eager: true }))
  .map(([file, handlers]) => {
    const names: string[] = [];
    const pattern = file.slice("../src/app".length, -"/route.ts".length).replace(/\[(\.\.\.)?(\w+)\]/g, (_, rest?: string, name = "") => {
      names.push(rest ? `...${name}` : name);
      return rest ? "(.+)" : "([^/]+)";
    });
    return { pattern: new RegExp(`^${pattern}$`), names, handlers };
  })
  .sort((a, b) => a.names.length - b.names.length);

const origin = "https://vng-support.invalid", storageKey = "vng-one-file";
type Saved = { token: string; sandboxes: [string, SandboxDocument][] };
const runtime = globalThis as typeof globalThis & { demoSandboxes?: Map<string, SandboxDocument> };
function restore(): Saved | null {
  try { return JSON.parse(sessionStorage.getItem(storageKey) ?? "null") as Saved | null; } catch { return null; }
}
const saved = restore(), token = saved?.token ?? newDemoToken();
runtime.demoSandboxes = new Map(saved?.sandboxes.map(([id, row]) => [id, { ...row, updatedAt: new Date(row.updatedAt), expiresAt: new Date(row.expiresAt) }]));
function store() {
  try { sessionStorage.setItem(storageKey, JSON.stringify({ token, sandboxes: [...runtime.demoSandboxes ?? []] })); } catch { /* A reload then starts with fresh samples. */ }
}

/** Browsers drop the cookie header from a real Request, so handlers get this instead. */
class PageRequest {
  url: string;
  method: string;
  headers: Headers;
  body: ReadableStream<Uint8Array> | null;
  signal = new AbortController().signal;
  constructor(url: string | URL, init: RequestInit = {}) {
    this.url = String(url);
    this.method = init.method ?? "GET";
    this.headers = new Headers(init.headers);
    this.body = new Response(init.body).body;
  }
}
Object.assign(globalThis, { Request: PageRequest });

async function answer(path: string, init: RequestInit): Promise<Response> {
  const url = new URL(path, origin), method = init.method ?? "GET";
  for (const { pattern, names, handlers } of routes) {
    const match = pattern.exec(url.pathname);
    if (!match || !handlers[method]) continue;
    const params = Object.fromEntries(names.map((name, i) => name.startsWith("...")
      ? [name.slice(3), match[i + 1].split("/").map(decodeURIComponent)] : [name, decodeURIComponent(match[i + 1])]));
    const headers = new Headers(init.headers);
    headers.set("cookie", `${demoCookie}=${token}`);
    const response = await handlers[method](new PageRequest(url, { ...init, headers }) as unknown as Request, { params: Promise.resolve(params as never) });
    store();
    return response;
  }
  return new Response(null, { status: 404 });
}

const network = window.fetch.bind(window);
let queue: Promise<unknown> = Promise.resolve();
window.fetch = (input, init = {}) => {
  if (typeof input !== "string" || !input.startsWith("/api/")) return network(input, init);
  // Long enough for the "working on it" state to be seen, as with a server.
  const next = queue.then(() => new Promise((done) => setTimeout(done, 220))).then(() => answer(input, init));
  queue = next.catch(() => undefined);
  return next;
};
