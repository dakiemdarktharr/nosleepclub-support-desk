import { LoginPanel } from "@/components/identity-ui";
import { pageTitle } from "@/lib/page-title";
export const generateMetadata = pageTitle("Sign in", "Đăng nhập");
export default function LoginPage() {
  return <LoginPanel />;
}
