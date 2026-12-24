import { supportApi, supportBody, requestId, enforceDemoRateLimit } from "@/lib/support-http";
import { asReviewer } from "@/lib/support-access";
import { draftReviewInformation } from "@/services/review-information";

export async function POST(request: Request, context: { params: Promise<{ id: string }> }) {
  return supportApi(async () => {
    enforceDemoRateLimit(request, "mutation");
    const id = requestId((await context.params).id);
    return asReviewer(request, async () =>
      draftReviewInformation(id, await supportBody(request)), { requestId: id });
  });
}
