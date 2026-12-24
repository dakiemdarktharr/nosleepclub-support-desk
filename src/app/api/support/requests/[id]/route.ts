import { incidentView } from "@/lib/support-incidents";
import { sharedRepliesForRequest } from "@/lib/support-groups";
import { supportApi, requestId } from "@/lib/support-http";
import { asTicket, forViewer } from "@/lib/support-access";
import { getSupportRequest, SupportError } from "@/lib/support-repository";
export const dynamic = "force-dynamic";
export async function GET(
  request: Request,
  context: { params: Promise<{ id: string }> },
) {
  return supportApi(async () => {
    const id = requestId((await context.params).id);
    return asTicket(request, id, async ({ reviewer }) => {
      const row = await getSupportRequest(id);
      if (!row)
        throw new SupportError("NOT_FOUND", "Không tìm thấy yêu cầu.", 404);
      const sharedReplies = await sharedRepliesForRequest(row.id);
      return forViewer({ ...row, ...(sharedReplies.length ? { sharedReplies } : {}),
        ...(row.incidentId ? { incident: await incidentView(row.incidentId) } : {}) }, reviewer);
    });
  });
}
