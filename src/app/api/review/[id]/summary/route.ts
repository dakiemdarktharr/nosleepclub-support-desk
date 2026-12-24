import { supportApi, supportBody, requestId, enforceDemoRateLimit } from "@/lib/support-http";
import { asReviewer } from "@/lib/support-access";
import { summarizeReviewRequest } from "@/services/review-summary";
export async function POST(request: Request, context: { params: Promise<{ id: string }> }) {
  return supportApi(async () => {
    // Read-only AI intake: do not consume the separate quota for workflow decisions.
    enforceDemoRateLimit(request, "intake");
    const id = requestId((await context.params).id);
    return asReviewer(request, async () =>
      summarizeReviewRequest(id, await supportBody(request)), { requestId: id });
  });
}
