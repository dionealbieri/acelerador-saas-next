const os = require("node:os");
const path = require("node:path");
const fs = require("node:fs");
const { execFileSync } = require("node:child_process");

const PID_FILE = path.join(os.tmpdir(), "acelerador-saas-e2e-server.pid");

module.exports = async function globalTeardown() {
  if (!fs.existsSync(PID_FILE)) return;

  const pid = Number(fs.readFileSync(PID_FILE, "utf8"));
  fs.rmSync(PID_FILE, { force: true });

  if (!pid) return;

  try {
    if (process.platform === "win32") {
      // Windows has no POSIX process groups, so a negative pid (the POSIX
      // way to kill an entire process tree) doesn't apply here. taskkill
      // with /T walks the process tree from this pid down, so Turbopack/
      // worker subprocesses started by `next dev` get killed too, and /F
      // forces termination since there's no graceful SIGTERM equivalent.
      execFileSync("taskkill", ["/PID", String(pid), "/T", "/F"], {
        stdio: "ignore",
      });
    } else {
      // Negative pid targets the whole process group spawned by `detached: true`,
      // so Turbopack/worker subprocesses started by `next dev` get killed too.
      process.kill(-pid, "SIGTERM");
    }
  } catch {
    // Process (or group/tree) already gone.
  }
};
