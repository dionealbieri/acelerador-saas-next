// Platform-wide permission axis — who administers acelerador-saas itself, not a
// tenant. Kept apart from `organizations.js` on purpose: ORGANIZATION_ROLES
// and `features` are both scoped to one organization, and platform staff
// exists specifically to cut across all of them (see ROADMAP.md "Admin /
// backoffice de plataforma"). A guard built as a special case of `can()`
// would risk a tenant-scoped grant reading as global access by accident.
export const PLATFORM_ROLES = ["admin"];

export function isStaff(user) {
  return PLATFORM_ROLES.includes(user?.platformRole);
}
