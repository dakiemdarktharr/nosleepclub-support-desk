import {
  supportApi,
  supportBody,
  enforceDemoRateLimit,
} from "@/lib/support-http";
import { asReviewer } from "@/lib/support-access";
import { createVerifyRun } from "@/services/verification";
import { listVerifyRuns } from "@/lib/verify-repository";
export const dynamic = "force-dynamic";
export async function POST(request: Request) {
  return supportApi(async () => {
    enforceDemoRateLimit(request, "mutation");
    return asReviewer(request, async () => createVerifyRun(await supportBody(request)));
  }, 201);
}
export async function GET(request: Request) {
  return supportApi(async () => asReviewer(request, () => listVerifyRuns()));
}
