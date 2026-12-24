/** Vercel overwrites these headers. Self-hosted deployments need a proxy that does too. */
export function clientKey(request: Request) {
  return (
    request.headers.get("x-real-ip") ||
    request.headers.get("x-forwarded-for")?.split(",")[0]?.trim() ||
    "anonymous"
  ).slice(0, 80);
}
