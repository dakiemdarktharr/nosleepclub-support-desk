import {
  supportApi,
  supportBody,
  requestId,
  enforceDemoRateLimit,
} from "@/lib/support-http";
import { asReviewer } from "@/lib/support-access";
import { getVerifyRun } from "@/lib/verify-repository";
import { changeVerifyRun } from "@/services/verification";
type Context = { params: Promise<{ id: string }> };
export const dynamic = "force-dynamic";
export async function GET(request: Request, context: Context) {
  return supportApi(async () =>
    asReviewer(request, async () => getVerifyRun(requestId((await context.params).id))));
}
export async function POST(request: Request, context: Context) {
  return supportApi(async () => {
    enforceDemoRateLimit(request, "mutation");
    return asReviewer(request, async () =>
      changeVerifyRun(
        requestId((await context.params).id),
        await supportBody(request),
      ));
  });
}
