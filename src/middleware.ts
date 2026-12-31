import { NextResponse, type NextRequest } from "next/server";
import { demoCookie, demoCookiePattern, demoMaxAgeSeconds, newDemoToken } from "@/lib/demo-cookie";

/** Give every visitor one sample-data sandbox id before the page fires parallel API calls.
 * The cookie never grants access to stored data. */
export function middleware(request: NextRequest) {
  const known = request.cookies.get(demoCookie)?.value ?? "";
  // Sent again on every visit: sample data lasts 24 hours after the last use, not after the first.
  const token = demoCookiePattern.test(known) ? known : newDemoToken();
  request.cookies.set(demoCookie, token);
  const response = NextResponse.next({ request: { headers: request.headers } });
  response.cookies.set(demoCookie, token, {
    httpOnly: true,
    sameSite: "lax",
    path: "/",
    maxAge: demoMaxAgeSeconds,
    secure: request.nextUrl.protocol === "https:",
  });
  return response;
}

export const config = {
  matcher: ["/((?!_next/static|_next/image|illustrations/|favicon.ico|api/identity).*)"],
};
