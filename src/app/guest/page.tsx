import { SupportWorkspace } from "@/components/support-workspace";
import { pageTitle } from "@/lib/page-title";
export const generateMetadata = pageTitle("Ask for help", "Tôi cần hỗ trợ");
export default function GuestPage() {
  return <SupportWorkspace guest />;
}
