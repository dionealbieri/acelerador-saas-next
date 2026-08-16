// Single authorization check point (ROADMAP.md "Autorização") — routes gate
// access with can(membership, "action:resource") instead of inline checks
// against `features` scattered across the codebase.
//
// The argument is the caller's membership in the active organization, not the
// user: since Fase 4 features are granted per organization (see
// `getActiveMembership`). A null membership simply can't do anything, so
// routes don't need a separate guard for "not a member of anything".
export function can(membership, permission) {
  return Boolean(membership?.features?.includes(permission));
}
