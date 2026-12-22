export const DEMO_EMAIL = "demo@payflan.com";
export const DEMO_PASSWORD = "demo1234";

export function isDemoMode(): boolean {
  return String(process.env.DEMO_MODE || "").trim().toLowerCase() === "true";
}
