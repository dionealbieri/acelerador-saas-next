const { and, eq, isNotNull, sql } = require("drizzle-orm");
const { db } = require("../../src/db/client.js");
const {
  users,
  verificationTokens,
  organizations,
  organizationMembers,
  organizationInvitations,
  plans,
  subscriptions,
  stripeEvents,
} = require("../../src/db/schema.js");
const { hashPassword } = require("../../src/lib/password.js");
const { generateToken, hashToken } = require("../../src/lib/tokens.js");
const {
  archiveStripePrice,
  archiveStripeProduct,
} = require("../../src/lib/stripe-client.js");

// Bypasses the HTTP API to set up state fast — the flow under test always
// goes through a real route, this is only for auxiliary setup.
//
// Every table goes in the list explicitly: `cascade` follows foreign keys, and
// `organizations` has none pointing at it from `users`, so truncating `users`
// alone would leave organizations behind and leak state across tests.
async function resetDb() {
  // Before wiping `plans`, archive whatever real Stripe Products/Prices the
  // *previous* test attached to it — otherwise every test run leaves real
  // objects behind in the Stripe test-mode account with nothing in our own
  // DB still pointing at them, and repeated `npm test` runs pile up
  // indefinitely (see also closeDb, which catches the very last test's).
  await archiveOrphanedStripePlans();

  await db.execute(
    sql`truncate table organization_invitations, organization_members, subscriptions, stripe_events, organizations, plans, verification_tokens, users restart identity cascade`
  );
  // Every real signup goes through createOrganizationWithOwner
  // (src/lib/organizations.js), which now requires a default plan to exist
  // (Fase 5.5 — Billing) — it throws otherwise. Truncating `plans` above
  // wipes it every time, so it's reseeded here, once per reset, the same
  // way a buyer's `npm run db:seed:plans` would before any real usage.
  // Billing-specific tests that need their own plans (a paid one, a custom
  // key) create them on top of this via the real admin API or
  // createOrganizationWithPlan below.
  await ensureDefaultPlan();
}

// Archives (Stripe can't hard-delete a Product with a Price attached) every
// Product/Price this DB still has a record of. A no-op — and no Stripe call
// at all — for any test file that never created a paid plan, since
// `plans.stripeProductId` is null for all of them; only e2e/billing/* ever
// populates it. Errors are logged, not thrown: a flaky Stripe call during
// cleanup shouldn't turn an otherwise-passing test red.
async function archiveOrphanedStripePlans() {
  const rows = await db
    .select({
      stripeProductId: plans.stripeProductId,
      stripePriceId: plans.stripePriceId,
    })
    .from(plans)
    .where(isNotNull(plans.stripeProductId));

  for (const row of rows) {
    try {
      // Product first — Stripe refuses to archive a Price still set as its
      // Product's default_price, and archiving the Product first sidesteps
      // that regardless of how default_price ended up set.
      await archiveStripeProduct(row.stripeProductId);
      if (row.stripePriceId) await archiveStripePrice(row.stripePriceId);
    } catch (error) {
      console.warn(
        `[e2e] Failed to archive Stripe product ${row.stripeProductId}:`,
        error.message
      );
    }
  }
}

async function ensureDefaultPlan() {
  const [existing] = await db
    .select()
    .from(plans)
    .where(eq(plans.isDefault, true));
  if (existing) return existing;

  const [plan] = await db
    .insert(plans)
    .values({
      key: "free",
      name: "Free",
      priceCents: 0,
      currency: "brl",
      interval: null,
      trialDays: 0,
      features: [],
      limits: { exampleItems: 3 },
      active: true,
      isDefault: true,
      sortOrder: 0,
    })
    .returning();
  return plan;
}

async function createUser({
  name = "Test User",
  email,
  password,
  confirmed = true,
  platformRole = null,
} = {}) {
  const passwordHash = await hashPassword(password);
  const [user] = await db
    .insert(users)
    .values({
      name,
      email,
      passwordHash,
      confirmedAt: confirmed ? new Date() : null,
      platformRole,
    })
    .returning();
  return user;
}

async function createOrganization({ name, slug } = {}) {
  const [organization] = await db
    .insert(organizations)
    .values({ name, slug })
    .returning();
  return organization;
}

async function addMember({
  organizationId,
  userId,
  role = "member",
  manualFeatures = [],
} = {}) {
  const [membership] = await db
    .insert(organizationMembers)
    .values({ organizationId, userId, role, manualFeatures })
    .returning();
  return membership;
}

// Creates a subscription row for an organization — every real organization
// has exactly one, inserted alongside it by createOrganizationWithOwner
// (src/lib/organizations.js). Defaults to the seeded default plan, matching
// what a brand-new organization gets in production with zero Stripe
// involvement.
async function createSubscription({
  organizationId,
  planId,
  status = "free",
  stripeCustomerId = null,
  stripeSubscriptionId = null,
  currentPeriodEnd = null,
  cancelAtPeriodEnd = false,
  trialEndsAt = null,
} = {}) {
  const resolvedPlanId = planId ?? (await ensureDefaultPlan()).id;
  const [subscription] = await db
    .insert(subscriptions)
    .values({
      organizationId,
      planId: resolvedPlanId,
      status,
      stripeCustomerId,
      stripeSubscriptionId,
      currentPeriodEnd,
      cancelAtPeriodEnd,
      trialEndsAt,
    })
    .returning();
  return subscription;
}

// The production invariant is "every user owns at least one organization,
// with a subscription pointing at some plan" (signup creates both). Fixtures
// that skip signup have to reproduce it, or the user they build can't
// exercise a single org-scoped route.
async function createUserWithOrganization({
  userName = "Test User",
  email,
  password,
  confirmed = true,
  name = "Test Org",
  slug = `test-org-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`,
  role = "owner",
  manualFeatures = [],
  planId,
  subscriptionOverrides = {},
} = {}) {
  const user = await createUser({ name: userName, email, password, confirmed });
  const organization = await createOrganization({ name, slug });
  const membership = await addMember({
    organizationId: organization.id,
    userId: user.id,
    role,
    manualFeatures,
  });
  const subscription = await createSubscription({
    organizationId: organization.id,
    planId,
    ...subscriptionOverrides,
  });
  return { user, organization, membership, subscription };
}

// Billing-test convenience: builds on createUserWithOrganization but resolves
// the plan by `key` instead of `id` — billing tests read more naturally
// against "premium" than a plan's uuid. The plan itself must already exist
// (seeded via ensureDefaultPlan, created through the real admin API, or
// inserted directly with createPlanRow below).
async function createOrganizationWithPlan({ planKey, ...rest } = {}) {
  const plan = await findPlanByKey(planKey);
  if (!plan) {
    throw new Error(
      `No plan with key "${planKey}" — create it before calling this helper.`
    );
  }
  return createUserWithOrganization({ ...rest, planId: plan.id });
}

// Inserts a plan row directly, bypassing the admin API/Stripe entirely —
// for tests that need a plan with specific `limits`/`features` and don't
// care about exercising the admin route or a real Stripe sync (see
// e2e/billing/plans-admin.test.js for the tests that *do* exercise Stripe).
async function createPlanRow({
  key,
  name = key,
  priceCents = 0,
  currency = "brl",
  interval = null,
  trialDays = 0,
  features = [],
  limits = {},
  active = true,
  isDefault = false,
  sortOrder = 0,
  stripeProductId = null,
  stripePriceId = null,
} = {}) {
  const [plan] = await db
    .insert(plans)
    .values({
      key,
      name,
      priceCents,
      currency,
      interval,
      trialDays,
      features,
      limits,
      active,
      isDefault,
      sortOrder,
      stripeProductId,
      stripePriceId,
    })
    .returning();
  return plan;
}

// Mints a real token and stores only its hash, exactly like the invite route
// does — the raw value comes back so the test can play the link the invitee
// would have clicked, including for states no route can produce on demand
// (already expired, already accepted).
async function createInvitation({
  organizationId,
  email,
  role = "member",
  invitedByUserId,
  expiresAt = new Date(Date.now() + 60 * 60 * 1000),
  acceptedAt = null,
} = {}) {
  const token = generateToken();
  const [invitation] = await db
    .insert(organizationInvitations)
    .values({
      organizationId,
      email,
      role,
      invitedByUserId,
      tokenHash: hashToken(token),
      expiresAt,
      acceptedAt,
    })
    .returning();
  return { invitation, token };
}

// Same idea as `createInvitation`, for the tokens that live in
// `verification_tokens`: mints a real token, stores only its hash, hands the
// raw value back. Exists so a test can set up states no route will produce on
// demand — a confirmation link already expired, a reset token already used.
async function createVerificationToken({
  userId,
  purpose,
  expiresAt = new Date(Date.now() + 60 * 60 * 1000),
  consumedAt = null,
} = {}) {
  const token = generateToken();
  const [record] = await db
    .insert(verificationTokens)
    .values({
      userId,
      tokenHash: hashToken(token),
      purpose,
      expiresAt,
      consumedAt,
    })
    .returning();
  return { record, token };
}

// Reading rows back is for contracts the HTTP layer doesn't expose — the
// bookkeeping timestamps, for instance. Anything a route *does* return should
// be asserted on the response, not here.
async function findUserByEmail(email) {
  const [user] = await db.select().from(users).where(eq(users.email, email));
  return user;
}

async function findVerificationTokens(userId) {
  return db
    .select()
    .from(verificationTokens)
    .where(eq(verificationTokens.userId, userId));
}

async function findOrganizationsForUser(userId) {
  return db
    .select({
      id: organizations.id,
      name: organizations.name,
      slug: organizations.slug,
      createdAt: organizations.createdAt,
      updatedAt: organizations.updatedAt,
      role: organizationMembers.role,
      manualFeatures: organizationMembers.manualFeatures,
    })
    .from(organizationMembers)
    .innerJoin(
      organizations,
      eq(organizations.id, organizationMembers.organizationId)
    )
    .where(eq(organizationMembers.userId, userId));
}

async function findMembership({ organizationId, userId } = {}) {
  const [membership] = await db
    .select()
    .from(organizationMembers)
    .where(
      and(
        eq(organizationMembers.organizationId, organizationId),
        eq(organizationMembers.userId, userId)
      )
    );
  return membership;
}

// Counting rows across the whole table (not per user) is how a test tells
// "the failed signup rolled back" from "it created an orphan organization".
async function findAllOrganizations() {
  return db.select().from(organizations);
}

async function findInvitations(organizationId) {
  return db
    .select()
    .from(organizationInvitations)
    .where(eq(organizationInvitations.organizationId, organizationId));
}

async function findPlanByKey(key) {
  const [plan] = await db.select().from(plans).where(eq(plans.key, key));
  return plan;
}

async function findSubscription(organizationId) {
  const [subscription] = await db
    .select()
    .from(subscriptions)
    .where(eq(subscriptions.organizationId, organizationId));
  return subscription;
}

async function findStripeEvents(stripeEventId) {
  return db
    .select()
    .from(stripeEvents)
    .where(eq(stripeEvents.stripeEventId, stripeEventId));
}

// This helper opens its own Postgres connection directly (bypassing the
// `next dev` server, which holds its own separate connection) — without
// closing it, Jest hangs after the suite finishes. Call from `afterAll` in
// any test file that imports this helper.
//
// Also archives any Stripe objects left by the *last* test in the file —
// resetDb's own archiving only ever cleans up what the *previous* test
// left behind, so without this, the final test's Products/Prices would be
// the one exception that survives every run.
async function closeDb() {
  await archiveOrphanedStripePlans();
  await db.$client.end();
}

module.exports = {
  resetDb,
  createUser,
  createOrganization,
  addMember,
  createSubscription,
  createUserWithOrganization,
  createOrganizationWithPlan,
  createPlanRow,
  createInvitation,
  createVerificationToken,
  findUserByEmail,
  findVerificationTokens,
  findOrganizationsForUser,
  findMembership,
  findAllOrganizations,
  findInvitations,
  findPlanByKey,
  findSubscription,
  findStripeEvents,
  closeDb,
};
