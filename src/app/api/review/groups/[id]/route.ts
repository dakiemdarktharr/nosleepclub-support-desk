import { getRequestGroup, sendGroupReply } from "@/lib/support-groups";
import { supportApi, supportBody, enforceDemoRateLimit } from "@/lib/support-http";
import { parseSupportQuery } from "@/lib/support-query";
import { asReviewer } from "@/lib/support-access";

export const dynamic = "force-dynamic";
type Context = { params: Promise<{ id: string }> };
export async function GET(request: Request, context: Context) {
  return supportApi(async () =>
    asReviewer(request, async () => getRequestGroup((await context.params).id, parseSupportQuery(request.url))));
}
export async function POST(request: Request, context: Context) {
  return supportApi(async () => {
    enforceDemoRateLimit(request, "mutation");
    return asReviewer(request, async (actor) =>
      sendGroupReply((await context.params).id, await supportBody(request), actor, parseSupportQuery(request.url)));
  });
}
