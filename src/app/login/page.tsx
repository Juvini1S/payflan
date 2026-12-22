import { redirect } from "next/navigation";
import { getDb } from "@/db";
import { requireSession } from "@/lib/auth";
import { getEnv } from "@/lib/env";
import { isDemoMode } from "@/lib/demo-mode";
import { ensureDemoSeeded } from "@/lib/demo-seed.service";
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

  const demoMode = isDemoMode();
  if (demoMode) {
    await ensureDemoSeeded();
  }

  const search = await props.searchParams;
  const db = await getDb();
  const hasAnyUser = Boolean(await db.query.users.findFirst());
  const allowPublicSignup =
    !demoMode &&
    String((await getEnv("ALLOW_PUBLIC_SIGNUP")) || "").toLowerCase() === "true";

  const isFirstSetup = !demoMode && !hasAnyUser;
  const allowRegistration = !demoMode && (isFirstSetup || allowPublicSignup);
  const initialMode: "login" | "register" =
    isFirstSetup || (allowRegistration && search.mode === "register")
      ? "register"
      : "login";

  const locale = await getServerLocale();

  return (
    <LoginForm
      locale={locale}
      demoMode={demoMode}
      allowRegistration={allowRegistration}
      isFirstSetup={isFirstSetup}
      initialMode={initialMode}
    />
  );
}
