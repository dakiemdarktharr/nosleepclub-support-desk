import {
  enforceDemoRateLimit,
  supportApi,
  supportBody,
} from "@/lib/support-http";
import { asTicket, forViewer } from "@/lib/support-access";
import { continueConversation } from "@/services/conversation";
export async function POST(
  request: Request,
  context: { params: Promise<{ id: string }> },
) {
  return supportApi(async () => {
    enforceDemoRateLimit(request, "intake");
    const { id } = await context.params;
    return asTicket(request, id, async ({ reviewer }) =>
      forViewer(await continueConversation(id, await supportBody(request)), reviewer));
  });
}
