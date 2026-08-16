const { spawn } = require("node:child_process");
const os = require("node:os");
const path = require("node:path");
const fs = require("node:fs");
const { PORT, BASE_URL, MAILDEV_API_URL } = require("../config");

const PID_FILE = path.join(os.tmpdir(), "acelerador-saas-e2e-server.pid");
const READY_TIMEOUT_MS = 60_000;
const MAILDEV_TIMEOUT_MS = 5_000;
const POLL_INTERVAL_MS = 250;

async function waitUntilReady(url, timeoutMs) {
  const deadline = Date.now() + timeoutMs;
  while (Date.now() < deadline) {
    try {
      const res = await fetch(url);
      if (res.ok) return;
    } catch {
      // Server not accepting connections yet, keep polling.
    }
    await new Promise((resolve) => setTimeout(resolve, POLL_INTERVAL_MS));
  }
  throw new Error(
    `E2E server didn't become ready at ${url} within ${timeoutMs}ms`
  );
}

async function checkMaildevReachable() {
  try {
    await waitUntilReady(MAILDEV_API_URL, MAILDEV_TIMEOUT_MS);
  } catch {
    throw new Error(
      `Maildev isn't reachable at ${MAILDEV_API_URL} — run \`npm run services:up\` before the E2E suite.`
    );
  }
}

// The `next dev` spawned below inherits STRIPE_SECRET_KEY from the
// environment and is what actually handles every HTTP request the E2E
// suite makes — including e2e/billing/*'s calls to real Stripe routes
// (/api/admin/plans, /api/billing/checkout, /api/billing/portal). A live
// key here means the *entire suite* creates real Products/Prices/Customers
// against production Stripe, not just the assertions made directly from
// e2e/helpers/stripe.js (which guards its own calls, but can't guard what
// happens inside this separate process). Checked once, before the server
// even starts, so a live key fails the whole run immediately instead of
// quietly succeeding while polluting a real account.
function assertNotLiveStripeKey() {
  const key = process.env.STRIPE_SECRET_KEY;
  if (key && !key.startsWith("sk_test_")) {
    throw new Error(
      "STRIPE_SECRET_KEY does not look like a Stripe test-mode key (must start " +
        'with "sk_test_") — refusing to start the E2E server against what looks ' +
        "like a live Stripe account. Use a test-mode secret key (see .env.example)."
    );
  }
}

module.exports = async function globalSetup() {
  assertNotLiveStripeKey();
  await checkMaildevReachable();

  // On Windows, node_modules/.bin/next is a next.cmd shim, not a directly
  // spawnable binary — spawn() needs shell: true to resolve it there.
  // On POSIX it's a real executable, so shell: true isn't needed (and
  // detached process-group semantics stay simpler without it).
  const nextBin = path.join(
    process.cwd(),
    "node_modules",
    ".bin",
    process.platform === "win32" ? "next.cmd" : "next"
  );
  const child = spawn(nextBin, ["dev", "-p", String(PORT)], {
    cwd: process.cwd(),
    stdio: "ignore",
    detached: true,
    shell: process.platform === "win32",
  });

  fs.writeFileSync(PID_FILE, String(child.pid));

  await waitUntilReady(`${BASE_URL}/api/health`, READY_TIMEOUT_MS);
};
