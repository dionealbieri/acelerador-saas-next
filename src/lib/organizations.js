import { randomBytes } from "node:crypto";
import { organizations, organizationMembers, subscriptions } from "@/db/schema";
import { getTranslator } from "@/lib/i18n";
import { getDefaultPlan } from "@/lib/plans";

// Two separate axes, on purpose (see ROADMAP.md "Multi-tenancy"):
// `role` says who administers the tenant, `features` says what the plan
// unlocked. Tying member management to `features` would leave an
// organization on the free plan with nobody able to manage it.
export const ORGANIZATION_ROLES = ["owner", "admin", "member"];

const MANAGER_ROLES = ["owner", "admin"];

// Roles someone can be invited as — you don't get handed ownership by email.
export const INVITABLE_ROLES = ["admin", "member"];

export function canManageMembers(membership) {
  return MANAGER_ROLES.includes(membership?.role);
}

const UUID_PATTERN =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

// Organization ids arrive from URLs and cookies, where anything can show up.
// Postgres raises a cast error on a malformed uuid, which would turn a
// nonsense cookie into a 500 instead of a fallback.
export function isUuid(value) {
  return typeof value === "string" && UUID_PATTERN.test(value);
}

export function slugify(name) {
  return (
    String(name)
      .normalize("NFD")
      // Strip the combining marks left behind by the decomposition above.
      .replace(/[\u0300-\u036f]/g, "")
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, "-")
      .replace(/^-+|-+$/g, "")
      .slice(0, 48) || "org"
  );
}

// The name is generated from the email's local part, so two different
// mailboxes with the same local part (joao@a.com, joao@b.com) produce the
// same name — the slug is unique, so it can't be a plain slugify of it.
export function defaultOrganizationName(email, t = getTranslator()) {
  const [localPart] = String(email).split("@");
  return t("organizations.defaultName", { name: localPart });
}

const SLUG_ATTEMPTS = 5;

// Runs inside the caller's transaction: at signup the organization and the
// user have to land together or not at all, otherwise a rejected duplicate
// email leaves an ownerless organization behind on every retry.
export async function createOrganizationWithOwner(tx, { name, userId }) {
  const base = slugify(name);

  for (let attempt = 0; attempt < SLUG_ATTEMPTS; attempt++) {
    const slug =
      attempt === 0 ? base : `${base}-${randomBytes(3).toString("hex")}`;

    // `onConflictDoNothing` instead of catching the unique violation: inside
    // a transaction the raised error would poison it, forcing a rollback of
    // the user insert too.
    const [organization] = await tx
      .insert(organizations)
      .values({ name, slug })
      .onConflictDoNothing({ target: organizations.slug })
      .returning();

    if (!organization) continue;

    const [membership] = await tx
      .insert(organizationMembers)
      .values({
        organizationId: organization.id,
        userId,
        role: "owner",
        // Nothing grants a manual feature at signup — billing does, per
        // organization, via the subscription inserted below.
        manualFeatures: [],
      })
      .returning();

    // Every organization gets a subscription row from birth — the default
    // plan, zero Stripe involvement (see ROADMAP.md "Fase 5.5 — Billing").
    // Fails loudly if no plan has isDefault: true — `npm run db:seed:plans`
    // is a required setup step, not an optional one.
    const defaultPlan = await getDefaultPlan(tx);
    if (!defaultPlan) {
      throw new Error(
        "No default plan found — run `npm run db:seed:plans` before creating organizations."
      );
    }
    await tx.insert(subscriptions).values({
      organizationId: organization.id,
      planId: defaultPlan.id,
      status: "free",
    });

    return { organization, membership };
  }

  throw new Error(`Could not derive a unique slug from "${name}"`);
}
