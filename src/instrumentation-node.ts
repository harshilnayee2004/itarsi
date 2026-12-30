import { endStaleHeartbeatAttempts } from "@/lib/db";

declare global {
  // eslint-disable-next-line no-var
  var _attemptTimeoutSweepTimer: ReturnType<typeof setInterval> | undefined;
}

const SWEEP_INTERVAL_MS = 30 * 1000;
const HEARTBEAT_TIMEOUT_MS = 2 * 60 * 1000;

if (!global._attemptTimeoutSweepTimer) {
  const runSweep = async () => {
    try {
      await endStaleHeartbeatAttempts(HEARTBEAT_TIMEOUT_MS);
    } catch (err: any) {
      console.error(
        "[attempts/timeout-sweep] Background sweep error:",
        err?.message || err,
      );
    }
  };

  void runSweep();
  const timer = setInterval(runSweep, SWEEP_INTERVAL_MS);
  if (typeof timer.unref === "function") {
    timer.unref();
  }
  global._attemptTimeoutSweepTimer = timer;
}
