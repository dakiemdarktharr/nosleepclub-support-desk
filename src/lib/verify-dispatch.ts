import { POST as submit, GET as list } from "@/app/api/support/requests/route";
import { GET as detail } from "@/app/api/support/requests/[id]/route";
import { GET as events } from "@/app/api/support/events/route";
import { GET as metrics } from "@/app/api/support/metrics/route";

/** Runs Verify cases through the public route handlers with the caller's own
 * cookies and address: same authentication, sandbox, rate limits and AI budget.
 * No network hop, so a forged Host header cannot redirect the cookies. */
export function verifyDispatcher(caller: Request): typeof fetch {
  const dispatch: typeof fetch = async (path, init) => {
    const url = new URL(String(path), new URL(caller.url).origin);
    const headers = new Headers(init?.headers);
    for (const name of ["cookie", "x-real-ip", "x-forwarded-for"]) {
      const value = caller.headers.get(name);
      if (value) headers.set(name, value);
    }
    const request = new Request(url, { method: init?.method ?? "GET", headers, body: init?.body });
    if (url.pathname === "/api/support/requests")
      return request.method === "POST" ? submit(request) : list(request);
    if (url.pathname === "/api/support/events") return events(request);
    if (url.pathname === "/api/support/metrics") return metrics(request);
    const id = url.pathname.match(/^\/api\/support\/requests\/([^/]+)$/)?.[1];
    if (id) return detail(request, { params: Promise.resolve({ id }) });
    return new Response(null, { status: 404 });
  };
  // The HTML build has a single async scope stack. Nested route handlers
  // must restore the caller's sandbox before the next readback enters it.
  let pending = Promise.resolve();
  return (path, init) => {
    const result = pending.then(() => dispatch(path, init));
    pending = result.then(() => undefined, () => undefined);
    return result;
  };
}
