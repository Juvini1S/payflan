import { redirect } from "next/navigation";
import { getDb } from "@/db";
import { requireSession } from "@/lib/auth";
import { getEnv } from "@/lib/env";
import { getServerLocale } from "@/lib/i18n.server";
import { LoginForm } from "@/components/LoginForm";

export const dynamic = "force-dynamic";

export default async function LoginPage(props: {
  searchParams: Promise<{ mode?: string }>;
}) {
  const auth = await requireSession();
  if (auth) {
    redirect("/dashboard");
  }

  const search = await props.searchParams;
  const db = await getDb();
  const hasAnyUser = Boolean(await db.query.users.findFirst());
  const allowPublicSignup =
    String((await getEnv("ALLOW_PUBLIC_SIGNUP")) || "").toLowerCase() === "true";

  const isFirstSetup = !hasAnyUser;
  const allowRegistration = isFirstSetup || allowPublicSignup;
  const initialMode: "login" | "register" =
    isFirstSetup || (allowRegistration && search.mode === "register")
      ? "register"
      : "login";

  const locale = await getServerLocale();

  return (
    <LoginForm
      locale={locale}
      allowRegistration={allowRegistration}
      isFirstSetup={isFirstSetup}
      initialMode={initialMode}
    />
  );
}
