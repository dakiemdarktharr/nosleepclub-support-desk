import {
  employeeIdSuggestions,
  parseEmployeeSuggestionPrefix,
  supportPage,
  parseSupportQuery,
} from "@/lib/support-query";
import {
  supportApi,
  supportBody,
  enforceDemoRateLimit,
  requireEmployeeIdentity,
  verifyModelOptions,
} from "@/lib/support-http";
import { asIntake, asReviewer, forViewer } from "@/lib/support-access";
import { dataScope } from "@/lib/data-scope";
import {
  listSupportRequests,
  listSupportSummaries,
} from "@/lib/support-repository";
import { submitSupport } from "@/services/support";
import { groupedSupportPage } from "@/lib/support-groups";
export const dynamic = "force-dynamic";
export async function POST(request: Request) {
  return supportApi(async () => {
    enforceDemoRateLimit(request, "ingress");
    const raw = await supportBody(request);
    return asIntake(request, raw, async () => {
      const body = await requireEmployeeIdentity(raw, request);
      // Only the server-validated exact fixture may use the verification allowance.
      enforceDemoRateLimit(request, body.verifyRunId ? "verify" : "intake");
      const row = await submitSupport(body, verifyModelOptions(request));
      return forViewer(row, dataScope().caller.tier === "reviewer");
    }, (winner) => forViewer(winner, false));
  }, 201);
}
export async function GET(request: Request) {
  return supportApi(async () => asReviewer(request, async () => {
    const view = new URL(request.url).searchParams.get("view");
    if (view === "grouped") return groupedSupportPage(parseSupportQuery(request.url));
    if (view === "employee-suggestions")
      return employeeIdSuggestions(parseEmployeeSuggestionPrefix(request.url), parseSupportQuery(request.url).division);
    if (view === "page")
      return supportPage(parseSupportQuery(request.url));
    return view === "summary" ? listSupportSummaries() : listSupportRequests();
  }, { seed: true }));
}
