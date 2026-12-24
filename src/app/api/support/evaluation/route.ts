import { supportApi, supportBody, enforceDemoRateLimit } from "@/lib/support-http";
import { evaluationReport } from "@/services/evaluation";
export const dynamic = "force-dynamic";
/** Public by design: computes a report from the posted numbers; reads and stores nothing. */
export async function POST(request: Request) {
  return supportApi(async () => {
    enforceDemoRateLimit(request, "mutation");
    return evaluationReport(await supportBody(request));
  });
}
