import { ReviewConsole } from "@/components/review-console";
import { ReviewGroup } from "@/components/review-group";
import { pageTitle } from "@/lib/page-title";
export const generateMetadata = pageTitle("Support desk", "Bàn hỗ trợ");

export default async function ReviewPage({
  searchParams,
}: {
  searchParams: Promise<{ requestId?: string | string[]; groupId?: string | string[]; division?: string | string[]; status?: string | string[]; verifyRunId?: string | string[] }>;
}) {
  const { requestId, groupId, division, status, verifyRunId } = await searchParams;
  if (typeof groupId === "string") return <ReviewGroup key={groupId} id={groupId} division={typeof division === "string" ? division : undefined} pendingOnly={status === "pending"} />;
  const id = typeof requestId === "string" ? requestId : undefined;
  const runId = typeof verifyRunId === "string" ? verifyRunId : undefined;
  return <ReviewConsole key={id ?? runId ?? "queue"} requestId={id} initialVerifyRunId={runId} />;
}
