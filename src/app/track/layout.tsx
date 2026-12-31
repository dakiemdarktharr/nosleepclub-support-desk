import type { ReactNode } from "react";
import { pageTitle } from "@/lib/page-title";
export const generateMetadata = pageTitle("Track a request", "Theo dõi yêu cầu");
export default function Layout({ children }: { children: ReactNode }) {
  return children;
}
