const { MAILDEV_API_URL } = require("../config");

const POLL_TIMEOUT_MS = 5_000;
const POLL_INTERVAL_MS = 200;

function addressMatches(email, to) {
  return (email.to || []).some((recipient) => recipient.address === to);
}

// Polls Maildev's REST API for the most recent email sent to `to` — emails
// are captured async by the SMTP server, so there's no guarantee it's there
// the instant the API call that triggered it returns.
async function waitForEmail(to, timeoutMs = POLL_TIMEOUT_MS) {
  const deadline = Date.now() + timeoutMs;

  while (Date.now() < deadline) {
    const res = await fetch(`${MAILDEV_API_URL}/email`);
    const emails = await res.json();
    const matches = emails
      .filter((email) => addressMatches(email, to))
      .sort((a, b) => new Date(b.date) - new Date(a.date));

    if (matches.length > 0) return matches[0];

    await new Promise((resolve) => setTimeout(resolve, POLL_INTERVAL_MS));
  }

  throw new Error(`No email arrived for ${to} within ${timeoutMs}ms`);
}

async function clearInbox() {
  await fetch(`${MAILDEV_API_URL}/email/all`, { method: "DELETE" });
}

// Every emailed link carries its token the same way (`?token=...`) — account
// confirmation and organization invites both go through here.
function extractTokenFromLink(email) {
  const match = (email.text || "").match(/[?&]token=([^\s&]+)/);
  if (!match) {
    throw new Error("No token found in email body");
  }
  return match[1];
}

const extractConfirmToken = extractTokenFromLink;

function extractOtpCode(email) {
  const match = (email.text || "").match(/\b(\d{6})\b/);
  if (!match) {
    throw new Error("No 6-digit code found in email body");
  }
  return match[1];
}

module.exports = {
  waitForEmail,
  clearInbox,
  extractTokenFromLink,
  extractConfirmToken,
  extractOtpCode,
};
