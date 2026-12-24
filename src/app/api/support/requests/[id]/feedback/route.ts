import {
  supportApi,
  supportBody,
  requestId,
  enforceDemoRateLimit,
} from "@/lib/support-http";
import { asTicket, forViewer } from "@/lib/support-access";
import { feedbackSupport } from "@/services/review";
export async function POST(
  request: Request,
  context: { params: Promise<{ id: string }> },
) {
  return supportApi(async () => {
    enforceDemoRateLimit(request, "mutation");
    const id = requestId((await context.params).id);
    return asTicket(request, id, async ({ reviewer }) =>
      forViewer(await feedbackSupport(id, await supportBody(request)), reviewer));
  });
}
