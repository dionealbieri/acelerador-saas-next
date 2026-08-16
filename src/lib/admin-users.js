import { randomBytes } from "node:crypto";
import {
  and,
  asc,
  count,
  desc,
  eq,
  ilike,
  inArray,
  isNotNull,
  isNull,
  sql,
} from "drizzle-orm";
import { db } from "@/db/client";
import {
  users,
  organizationMembers,
  organizations,
  subscriptions,
  plans,
} from "@/db/schema";
import { hashPassword } from "@/lib/password";
import { normalizeEmail } from "@/lib/email";
import {
  createOrganizationWithOwner,
  defaultOrganizationName,
} from "@/lib/organizations";
import {
  TOKEN_PURPOSES,
  issueVerificationToken,
  hasVerificationToken,
} from "@/lib/verification-tokens";
import {
  sendAccountSetupEmail,
  sendConfirmationEmail,
  sendPasswordResetEmail,
} from "@/lib/auth-emails";
import {
  accountSetupTokenTtlMs,
  confirmationTokenTtlMs,
  passwordResetTokenTtlMs,
} from "@/config/auth";

const UNIQUE_VIOLATION = "23505";

const PAGE_SIZE = 20;

// "Active" means usable right now: confirmed *and* not disabled. A pending
// account and a disabled one are both "inactive" for this purpose even
// though they got there differently — the users listing's Ações column is
// what tells them apart (Reenviar vs. Ativar).
function isActive(user) {
  return Boolean(user.confirmedAt) && !user.disabledAt;
}

// Which plan/renewal date to show for a user that belongs to more than one
// organization: the oldest membership, same "default org" rule
// getDefaultMembership() (src/lib/organization-guard.js) uses everywhere
// else — this listing doesn't otherwise resolve an active_org cookie to
// pick a different one. One extra query for the whole page instead of one
// per row: PAGE_SIZE is small (20), but N+1 is still N+1.
async function getPlanSummariesForUsers(userIds) {
  if (userIds.length === 0) return new Map();

  const rows = await db
    .select({
      userId: organizationMembers.userId,
      membershipCreatedAt: organizationMembers.createdAt,
      planName: plans.name,
      currentPeriodEnd: subscriptions.currentPeriodEnd,
    })
    .from(organizationMembers)
    .innerJoin(
      organizations,
      eq(organizations.id, organizationMembers.organizationId)
    )
    .leftJoin(
      subscriptions,
      eq(subscriptions.organizationId, organizationMembers.organizationId)
    )
    .leftJoin(plans, eq(plans.id, subscriptions.planId))
    .where(inArray(organizationMembers.userId, userIds))
    .orderBy(
      asc(organizationMembers.userId),
      asc(organizationMembers.createdAt)
    );

  const summaries = new Map();
  for (const row of rows) {
    if (!summaries.has(row.userId)) {
      summaries.set(row.userId, {
        planName: row.planName,
        currentPeriodEnd: row.currentPeriodEnd,
      });
    }
  }
  return summaries;
}

// The organization created alongside each account isn't shown here —
// organizations stay a hidden structural entity for now (see ROADMAP.md),
// so this listing is scoped to what's actually surfaced: the user. Plan and
// renewal date are the exception (Fase 5.5 — Billing): support needs them
// at a glance without opening the tenant's own /billing page.
export async function listUsers({ q, page = 1 } = {}) {
  const search = q?.trim();
  const where = search ? ilike(users.email, `%${search}%`) : undefined;

  const [{ value: total }] = await db
    .select({ value: count() })
    .from(users)
    .where(where);

  const rows = await db
    .select({
      id: users.id,
      name: users.name,
      email: users.email,
      confirmedAt: users.confirmedAt,
      disabledAt: users.disabledAt,
      createdAt: users.createdAt,
      lastLoginAt: users.lastLoginAt,
    })
    .from(users)
    .where(where)
    .orderBy(desc(users.createdAt))
    .limit(PAGE_SIZE)
    .offset((page - 1) * PAGE_SIZE);

  const planSummaries = await getPlanSummariesForUsers(rows.map((r) => r.id));

  const items = rows.map((row) => ({
    ...row,
    active: isActive(row),
    // Null for a user with no organization at all (the platform-admin
    // bootstrap account, see src/db/seed.js) — never for a real tenant,
    // every organization has a subscription from birth.
    planName: planSummaries.get(row.id)?.planName ?? null,
    currentPeriodEnd: planSummaries.get(row.id)?.currentPeriodEnd ?? null,
  }));

  return { items, page, pageSize: PAGE_SIZE, total };
}

export async function getUserStats() {
  const [{ value: total }] = await db.select({ value: count() }).from(users);
  const [{ value: active }] = await db
    .select({ value: count() })
    .from(users)
    .where(and(isNotNull(users.confirmedAt), isNull(users.disabledAt)));

  return { total, active, inactive: total - active };
}

// Bumps `session_epoch` in the same breath: without it, the cookie already
// out there stays valid for the rest of its 7-day TTL, and disabling would
// only take effect the next time the person happens to log in — see
// ROADMAP.md "Admin / backoffice de plataforma".
export async function disableUser(userId) {
  const [user] = await db
    .update(users)
    .set({
      disabledAt: new Date(),
      sessionEpoch: sql`${users.sessionEpoch} + 1`,
    })
    .where(eq(users.id, userId))
    .returning();

  return user ?? null;
}

// No epoch bump needed here — disabling already ended whatever session
// existed, so there's nothing left to invalidate on the way back in.
export async function enableUser(userId) {
  const [user] = await db
    .update(users)
    .set({ disabledAt: null })
    .where(eq(users.id, userId))
    .returning();

  return user ?? null;
}

// Creates the account the same way signup does — user and organization
// together in one transaction, reusing `createOrganizationWithOwner()`
// (src/pages/api/auth/signup.js does the same) so this doesn't become a
// second place the two can fall out of sync. The organization name is the
// same default signup picks (derived from the email) rather than a field in
// the admin's form — organizations stay a hidden structural entity for now
// (see ROADMAP.md), so there's nothing to show that name to yet.
//
// The account gets a password nobody — including the admin — will ever
// know: a random value hashed and thrown away. There is nothing to give the
// customer yet, only a link that lets them set their own (see
// ROADMAP.md, "Como a conta criada pelo admin ganha senha").
export async function createAccountForCustomer({ name, email: rawEmail }) {
  const email = normalizeEmail(rawEmail);
  const placeholderHash = await hashPassword(randomBytes(32).toString("hex"));

  let user;
  try {
    user = await db.transaction(async (tx) => {
      const [created] = await tx
        .insert(users)
        .values({ name, email, passwordHash: placeholderHash })
        .returning();

      await createOrganizationWithOwner(tx, {
        name: defaultOrganizationName(email),
        userId: created.id,
      });

      return created;
    });
  } catch (error) {
    if (error.cause?.code === UNIQUE_VIOLATION) {
      return { status: "duplicate" };
    }
    throw error;
  }

  const token = await issueVerificationToken(db, {
    userId: user.id,
    purpose: TOKEN_PURPOSES.accountSetup,
    ttlMs: accountSetupTokenTtlMs,
  });
  await sendAccountSetupEmail({ to: email, token });

  return { status: "created", user };
}

// One button, three outcomes depending on where the account already stands
// — there's no column recording "the admin created this", so it's derived
// from what's already there:
//
//   - confirmed                       -> reset password on the customer's
//                                        behalf, same link `password/forgot`
//                                        sends when they ask for it
//                                        themselves.
//   - unconfirmed + has an
//     `accountSetup` token in its
//     history                         -> admin-created, still pending: a
//                                        fresh setup link.
//   - unconfirmed + no such token     -> self-signup stuck on the double
//                                        opt-in: the same confirmation email
//                                        `confirm/resend` sends.
export async function resendAccess(userId) {
  const [user] = await db.select().from(users).where(eq(users.id, userId));
  if (!user) return { status: "not_found" };

  if (user.confirmedAt) {
    const token = await issueVerificationToken(db, {
      userId: user.id,
      purpose: TOKEN_PURPOSES.passwordReset,
      ttlMs: passwordResetTokenTtlMs,
    });
    await sendPasswordResetEmail({ to: user.email, token });
    return { status: "password_reset_sent" };
  }

  const isAdminCreated = await hasVerificationToken({
    userId,
    purpose: TOKEN_PURPOSES.accountSetup,
  });

  if (isAdminCreated) {
    const token = await issueVerificationToken(db, {
      userId,
      purpose: TOKEN_PURPOSES.accountSetup,
      ttlMs: accountSetupTokenTtlMs,
    });
    await sendAccountSetupEmail({ to: user.email, token });
    return { status: "setup_link_sent" };
  }

  const token = await issueVerificationToken(db, {
    userId,
    purpose: TOKEN_PURPOSES.emailConfirmation,
    ttlMs: confirmationTokenTtlMs,
  });
  await sendConfirmationEmail({ to: user.email, token });
  return { status: "confirmation_sent" };
}
