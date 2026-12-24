import { z } from "zod";
import { supportApi, supportBody, enforceDemoRateLimit } from "@/lib/support-http";
import { asReviewer } from "@/lib/support-access";
import { incidentQueue, publishIncident } from "@/lib/support-incidents";
export const dynamic = "force-dynamic";
export async function GET(request: Request) {
  return supportApi(async () => asReviewer(request, () => incidentQueue(), { seed: true }));
}
export async function POST(request: Request) {
  return supportApi(async () => {
    enforceDemoRateLimit(request, "mutation");
    return asReviewer(request, async (actor) => {
      const body = z.object({ id: z.string().uuid(), version: z.number(), state: z.string(), updateId: z.string().uuid() }).strict().parse(await supportBody(request));
      const { id, ...input } = body;
      return publishIncident(id, input, actor);
    });
  });
}
