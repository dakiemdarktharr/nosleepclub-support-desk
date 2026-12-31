import { DemoAuthorityPanel } from "@/components/demo-authority-panel";
import { pageTitle } from "@/lib/page-title";
export const generateMetadata = pageTitle("Demo access and quota", "Sổ quyền và quota demo");
export default function Page() { return <DemoAuthorityPanel />; }
