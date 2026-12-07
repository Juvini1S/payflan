import { redirect } from "next/navigation";
import { requireSession } from "@/lib/auth";
import { LoginForm } from "@/components/LoginForm";

export const dynamic = "force-dynamic";

export default async function LoginPage() {
  const auth = await requireSession();
  if (auth) {
    redirect("/dashboard");
  }
  return <LoginForm />;
}
