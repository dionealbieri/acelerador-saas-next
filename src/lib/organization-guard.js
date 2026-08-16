import { and, asc, eq } from "drizzle-orm";
import { db } from "@/db/client";
import {
  organizations,
  organizationMembers,
  subscriptions,
  plans,
} from "@/db/schema";
import { isUuid } from "@/lib/organizations";

export const ACTIVE_ORG_COOKIE = "active_org";

// Tied to the session's lifetime: the preference is meaningless once the
// user has to log in again.
const ACTIVE_ORG_TTL_MS = 7 * 24 * 60 * 60 * 1000;

// A preference, not a credential — see ROADMAP.md "Multi-tenancy". It says
// which organization the user last chose; what they may *see* is re-derived
// from the membership row on every request, so a forged value buys nothing.
// HttpOnly because nothing in the browser needs to read it: switching goes
// through POST /api/organizations/active.
export function activeOrganizationCookie(organizationId) {
  const secure = process.env.NODE_ENV === "production" ? "; Secure" : "";
  return `${ACTIVE_ORG_COOKIE}=${organizationId}; HttpOnly; Path=/; Max-Age=${
    ACTIVE_ORG_TTL_MS / 1000
  }; SameSite=Lax${secure}`;
}

// The shape every org-scoped route works with: identity of the tenant plus
// this user's standing in it. Left-joins subscriptions/plans defensively —
// every org is guaranteed one (see createOrganizationWithOwner), but a null
// row here degrades to "no plan features/limits" instead of a crash.
const membershipColumns = {
  id: organizations.id,
  name: organizations.name,
  slug: organizations.slug,
  role: organizationMembers.role,
  membershipId: organizationMembers.id,
  manualFeatures: organizationMembers.manualFeatures,
  planFeatures: plans.features,
  limits: plans.limits,
  planId: plans.id,
  planKey: plans.key,
  subscriptionStatus: subscriptions.status,
};

// Two sources write to "what this membership can do" (see ROADMAP.md "Fase
// 5.5 — Billing"): `organizationMembers.manualFeatures`, granted by hand
// (e.g. a sale made outside Stripe), and `plans.features`, granted by the
// org's active subscription and synced by the Stripe webhook. This is the
// only place they're combined — every downstream caller (can(), the routes
// that return `membership.features`) keeps reading a single `features`
// array and never needs to know there are two writers behind it.
function withEffectiveFeatures(row) {
  if (!row) return null;
  const { manualFeatures, planFeatures, ...rest } = row;
  return {
    ...rest,
    features: [
      ...new Set([...(manualFeatures ?? []), ...(planFeatures ?? [])]),
    ],
    limits: rest.limits ?? {},
  };
}

function membershipQuery() {
  return db
    .select(membershipColumns)
    .from(organizationMembers)
    .innerJoin(
      organizations,
      eq(organizations.id, organizationMembers.organizationId)
    )
    .leftJoin(
      subscriptions,
      eq(subscriptions.organizationId, organizationMembers.organizationId)
    )
    .leftJoin(plans, eq(plans.id, subscriptions.planId));
}

export async function getMembership({ userId, organizationId }) {
  if (!isUuid(organizationId)) return null;

  const [membership] = await membershipQuery().where(
    and(
      eq(organizationMembers.userId, userId),
      eq(organizationMembers.organizationId, organizationId)
    )
  );

  return withEffectiveFeatures(membership) ?? null;
}

// The default is the oldest membership — for most accounts, the organization
// created for them at signup.
export async function getDefaultMembership(userId) {
  const [membership] = await membershipQuery()
    .where(eq(organizationMembers.userId, userId))
    .orderBy(asc(organizationMembers.createdAt), asc(organizationMembers.id))
    .limit(1);

  return withEffectiveFeatures(membership) ?? null;
}

// Counterpart of `requireUser` for the tenant half of a request: resolves the
// active organization from the cookie, and falls back to the default whenever
// that cookie doesn't name one the user is currently a member of — expired
// choice, organization they were removed from, or an outright forgery.
export async function getActiveMembership(req, userId) {
  const organizationId = req.cookies?.[ACTIVE_ORG_COOKIE];

  if (organizationId) {
    const membership = await getMembership({ userId, organizationId });
    if (membership) return membership;
  }

  return getDefaultMembership(userId);
}

export async function listMembershipsForUser(userId) {
  const rows = await membershipQuery()
    .where(eq(organizationMembers.userId, userId))
    .orderBy(asc(organizationMembers.createdAt), asc(organizationMembers.id));

  return rows.map(withEffectiveFeatures);
}
