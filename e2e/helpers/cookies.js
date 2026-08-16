// `fetch` doesn't manage cookies across calls, so tests extract the
// session cookie from a login/otp-verify response and pass it back
// explicitly as a `Cookie` header on subsequent requests.
function extractCookie(res, name) {
  const setCookie = res.headers.get("set-cookie");
  if (!setCookie) {
    throw new Error("Response has no Set-Cookie header");
  }

  const match = setCookie.match(new RegExp(`${name}=[^;]+`));
  if (!match) {
    throw new Error(`No "${name}" cookie found in Set-Cookie: ${setCookie}`);
  }

  return match[0];
}

function extractSessionCookie(res) {
  return extractCookie(res, "session");
}

// The active organization is a plain preference cookie, not a credential —
// the authority on what a user may see is the membership row, re-checked on
// every request. Tests forge this one on purpose to prove that.
function extractActiveOrgCookie(res) {
  return extractCookie(res, "active_org");
}

// A request that is both authenticated and scoped to an organization carries
// two cookies; `fetch` wants them in one header.
function cookieHeader(...cookies) {
  return cookies.filter(Boolean).join("; ");
}

module.exports = {
  extractCookie,
  extractSessionCookie,
  extractActiveOrgCookie,
  cookieHeader,
};
