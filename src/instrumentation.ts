export async function register() {
  if (process.env.NEXT_RUNTIME !== "nodejs") {
    return;
  }

  const autoEnabled =
    String(process.env.BACKUP_AUTO_ENABLED || "").toLowerCase() === "true";
  if (!autoEnabled) {
    return;
  }

  const globalState = globalThis as typeof globalThis & {
    __paymentsBackupTimerStarted?: boolean;
  };
  if (globalState.__paymentsBackupTimerStarted) {
    return;
  }
  globalState.__paymentsBackupTimerStarted = true;

  const hours = Math.max(1, Number(process.env.BACKUP_INTERVAL_HOURS || 24) || 24);
  const intervalMs = hours * 60 * 60 * 1000;

  console.log(
    `[Payments Backup] Automatic Telegram DB backup enabled (every ${hours}h).`,
  );

  const runJob = async () => {
    try {
      const { runDatabaseBackupToTelegram } = await import(
        "@/lib/backup.service"
      );
      const res = await runDatabaseBackupToTelegram({ trigger: "auto" });
      if (res.ok) {
        console.log(
          `[Payments Backup] Sent ${res.filename} (${res.sizeBytes} bytes) to Telegram.`,
        );
      } else {
        console.warn(`[Payments Backup] Skipped/failed: ${res.error}`);
      }
    } catch (err) {
      console.error("[Payments Backup] Unexpected error:", err);
    }
  };

  const timer = setInterval(() => {
    void runJob();
  }, intervalMs);
  if (typeof timer.unref === "function") {
    timer.unref();
  }
}
