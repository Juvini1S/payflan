export async function register() {
  if (process.env.NEXT_RUNTIME !== "nodejs") {
    return;
  }

  // 0) Auto-seed Demo Mode database if DEMO_MODE=true
  if (String(process.env.DEMO_MODE || "").trim().toLowerCase() === "true") {
    try {
      const { ensureDemoSeeded } = await import("@/lib/demo-seed.service");
      await ensureDemoSeeded();
    } catch (err) {
      console.error("[PayFlan Demo] Auto-seed error:", err);
    }
  }

  const globalState = globalThis as typeof globalThis & {
    __paymentsBackupTimerStarted?: boolean;
    __paymentsExpiryReminderTimerStarted?: boolean;
    __paymentsAbandonedRecoveryTimerStarted?: boolean;
  };

  // 1) Automatic Telegram SQLite DB backup scheduler (opt-in)
  const autoBackupEnabled =
    String(process.env.BACKUP_AUTO_ENABLED || "").toLowerCase() === "true";
  if (autoBackupEnabled && !globalState.__paymentsBackupTimerStarted) {
    globalState.__paymentsBackupTimerStarted = true;

    const hours = Math.max(
      1,
      Number(process.env.BACKUP_INTERVAL_HOURS || 24) || 24,
    );
    const intervalMs = hours * 60 * 60 * 1000;

    console.log(
      `[Payments Backup] Automatic Telegram DB backup enabled (every ${hours}h).`,
    );

    const runBackupJob = async () => {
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

    const backupTimer = setInterval(() => {
      void runBackupJob();
    }, intervalMs);
    if (typeof backupTimer.unref === "function") {
      backupTimer.unref();
    }
  }

  // 2) Automatic 7-day license expiry reminders (email + Telegram + webhook)
  // Enabled by default; set EXPIRY_REMINDERS_ENABLED=false to disable.
  const remindersDisabled =
    String(process.env.EXPIRY_REMINDERS_ENABLED || "true").toLowerCase() ===
    "false";
  if (!remindersDisabled && !globalState.__paymentsExpiryReminderTimerStarted) {
    globalState.__paymentsExpiryReminderTimerStarted = true;
    const windowDays = Math.max(
      1,
      Math.min(60, Number(process.env.EXPIRY_REMINDER_DAYS || 7) || 7),
    );
    const checkIntervalMs = 12 * 60 * 60 * 1000; // Every 12 hours (idempotent per expiry date)

    console.log(
      `[Payments Reminders] Automatic license expiry reminders enabled (${windowDays}d window, checked every 12h).`,
    );

    const runReminderJob = async () => {
      try {
        const { runLicenseExpiryReminders } = await import(
          "@/lib/expiry-reminder.service"
        );
        const res = await runLicenseExpiryReminders({
          windowDays,
          trigger: "auto",
        });
        if (res.sent > 0 || res.errors.length > 0) {
          console.log(
            `[Payments Reminders] Checked ${res.checked} licenses, sent ${res.sent} reminder(s), errors=${res.errors.length}.`,
          );
        }
      } catch (err) {
        console.error("[Payments Reminders] Unexpected error:", err);
      }
    };

    const initialTimer = setTimeout(() => {
      void runReminderJob();
    }, 60_000);
    if (typeof initialTimer.unref === "function") {
      initialTimer.unref();
    }

    const recurringTimer = setInterval(() => {
      void runReminderJob();
    }, checkIntervalMs);
    if (typeof recurringTimer.unref === "function") {
      recurringTimer.unref();
    }
  }

  // 3) Automatic abandoned checkout recovery emails (opt-in per store in Tienda & Marca)
  if (!globalState.__paymentsAbandonedRecoveryTimerStarted) {
    globalState.__paymentsAbandonedRecoveryTimerStarted = true;
    const recoveryIntervalMs = 30 * 60 * 1000; // Every 30 minutes

    const runRecoveryJob = async () => {
      try {
        const { runAbandonedCheckoutReminders } = await import(
          "@/lib/abandoned-recovery.service"
        );
        const res = await runAbandonedCheckoutReminders();
        if (res.sent > 0 || res.errors.length > 0) {
          console.log(
            `[Payments Recovery] Checked ${res.checked} pending orders, sent ${res.sent} reminder(s), errors=${res.errors.length}.`,
          );
        }
      } catch (err) {
        console.error("[Payments Recovery] Unexpected error:", err);
      }
    };

    const recoveryTimer = setInterval(() => {
      void runRecoveryJob();
    }, recoveryIntervalMs);
    if (typeof recoveryTimer.unref === "function") {
      recoveryTimer.unref();
    }
  }
}
