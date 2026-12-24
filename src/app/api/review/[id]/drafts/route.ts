import { supportApi, supportBody, requestId, enforceDemoRateLimit } from "@/lib/support-http";
import { asReviewer } from "@/lib/support-access";
import { draftReviewReasons } from "@/services/review-drafts";
export async function POST(request: Request, context: { params: Promise<{ id: string }> }) {
  return supportApi(async () => {
    enforceDemoRateLimit(request, "mutation");
    const id = requestId((await context.params).id);
    return asReviewer(request, async () =>
      draftReviewReasons(id, await supportBody(request)), { requestId: id });
  });
}
