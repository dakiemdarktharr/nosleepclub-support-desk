import { supportApi } from "@/lib/support-http";
import { asReviewer } from "@/lib/support-access";
import { supportMetrics } from "@/lib/support-query";
export const dynamic = "force-dynamic";
export async function GET(request: Request) {
  return supportApi(async () => asReviewer(request, async () => ({
    scope:
      "All persisted synthetic requests, including Verify; not real-user outcome metrics",
    ...(await supportMetrics()),
  }), { seed: true }));
}
