// Single choke point for numeric quota checks, mirroring can.js for boolean
// features. `membership.limits` is the *effective* plan's limits object,
// already resolved by getMembership/getActiveMembership
// (src/lib/organization-guard.js) — callers never touch `plans` directly.
//
// An absent key or an explicit `null` value both mean unlimited: a plan
// simply doesn't mention a resource it doesn't cap. This is what lets the
// template ship generic — the resource itself ("projects", "seats",
// "storageMb") is whatever a buyer's own code decides to check.
export function getLimit(membership, key) {
  const value = membership?.limits?.[key];
  return value === undefined ? null : value;
}

export function withinLimit(membership, key, currentCount) {
  const limit = getLimit(membership, key);
  return limit === null || currentCount < limit;
}
