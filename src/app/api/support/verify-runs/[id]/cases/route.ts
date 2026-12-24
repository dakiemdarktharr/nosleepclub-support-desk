import {
  supportApi,
  supportBody,
  requestId,
  enforceDemoRateLimit,
} from "@/lib/support-http";
import { asReviewer } from "@/lib/support-access";
import { verifyDispatcher } from "@/lib/verify-dispatch";
import { executeVerifyCase } from "@/services/verification";
import { getVerifyRun } from "@/lib/verify-repository";
import { cachePackId } from "@/domain/cache-verification";
export const dynamic = "force-dynamic";
export const maxDuration = 60;
export async function POST(
  request: Request,
  context: { params: Promise<{ id: string }> },
) {
  return supportApi(async () => asReviewer(request, async () => {
    const id = requestId((await context.params).id);
    const run = await getVerifyRun(id);
    enforceDemoRateLimit(request, run.pack === cachePackId ? "cache-verify" : "verify");
    return executeVerifyCase(
      id,
      await supportBody(request),
      verifyDispatcher(request),
    );
  }));
}
