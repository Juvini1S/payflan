import { redirect } from "next/navigation";
import { getDb } from "@/db";
import { requireSession } from "@/lib/auth";
import { getEnv } from "@/lib/env";
import { LoginForm } from "@/components/LoginForm";

export const dynamic = "force-dynamic";

export default async function LoginPage() {
  const auth = await requireSession();
  if (auth) {
    redirect("/dashboard");
  }

  const db = await getDb();
  const hasAnyUser = Boolean(await db.query.users.findFirst());
  const allowPublicSignup =
    String((await getEnv("ALLOW_PUBLIC_SIGNUP")) || "").toLowerCase() === "true";

  return <LoginForm allowRegistration={!hasAnyUser || allowPublicSignup} />;
}
