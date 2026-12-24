import { auditPage, parseSupportQuery } from "@/lib/support-query";
import { supportApi, requestId } from "@/lib/support-http";
import { asReviewer } from "@/lib/support-access";
import {
  getSupportRequest,
  SupportError,
  listSupportRequests,
} from "@/lib/support-repository";
export const dynamic = "force-dynamic";
export async function GET(request: Request) {
  return supportApi(async () => asReviewer(request, async () => {
    if (new URL(request.url).searchParams.get("view") === "page")
      return auditPage(parseSupportQuery(request.url));
    const id = new URL(request.url).searchParams.get("requestId");
    if (id) {
      const row = await getSupportRequest(requestId(id));
      if (!row)
        throw new SupportError("NOT_FOUND", "Không tìm thấy yêu cầu.", 404);
      return row.events;
    }
    return (await listSupportRequests())
      .flatMap((row) => row.events)
      .sort((a, b) => b.timestamp.localeCompare(a.timestamp))
      .slice(0, 300);
  }, { seed: true }));
}
