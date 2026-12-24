import {
  supportApi,
  supportBody,
  requestId,
  enforceDemoRateLimit,
} from "@/lib/support-http";
import { asReviewer } from "@/lib/support-access";
import { reviewSupport } from "@/services/review";
export async function POST(
  request: Request,
  context: { params: Promise<{ id: string }> },
) {
  return supportApi(async () => {
    enforceDemoRateLimit(request, "mutation");
    const id = requestId((await context.params).id);
    return asReviewer(request, async (actor) =>
      reviewSupport(id, await supportBody(request), actor), { requestId: id });
  });
}
