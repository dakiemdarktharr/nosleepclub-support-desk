import { RequestDetail } from "@/components/request-detail";
import { pageTitle } from "@/lib/page-title";
export const generateMetadata = pageTitle("Your request", "Yêu cầu của bạn");
export default async function Page({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  return <RequestDetail id={(await params).id} />;
}
