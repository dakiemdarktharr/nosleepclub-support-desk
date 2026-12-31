import { HelpPage } from "@/components/help-page";
import { pageTitle } from "@/lib/page-title";
export const generateMetadata = pageTitle("Help", "Hướng dẫn");
export default function Help() {
  return <HelpPage />;
}
