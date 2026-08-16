import { sql } from "drizzle-orm";
import {
  pgTable,
  uuid,
  text,
  timestamp,
  integer,
  boolean,
  jsonb,
  unique,
} from "drizzle-orm/pg-core";

// Every table carries this pair. `$onUpdate` fires on Drizzle `.update()`
// calls, so the app is the only writer that keeps it honest — that's the
// deliberate trade (see ROADMAP.md); editing rows straight in psql is not a
// supported path. Both the default and the bump read the transaction clock
// rather than the Node clock, so a row that was never updated reads
// `updated_at === created_at` exactly, with no skew between the app host and
// the database.
const updatedAt = () =>
  timestamp("updated_at")
    .notNull()
    .defaultNow()
    .$onUpdate(() => sql`now()`);

export const users = pgTable("users", {
  id: uuid("id").defaultRandom().primaryKey(),
  createdAt: timestamp("created_at").notNull().defaultNow(),
  updatedAt: updatedAt(),
  email: text("email").notNull().unique(),
  // Free text, no split first/last — the form (signup, settings, admin
  // creation) collects a single "nome" field, and nothing downstream needs
  // to address the person by first name alone.
  name: text("name").notNull(),
  // Null until the confirmation email is clicked.
  confirmedAt: timestamp("confirmed_at"),
  passwordHash: text("password_hash").notNull(),
  // What makes revocation possible without a `sessions` table: the value is
  // baked into the signed session cookie and compared on every read, so
  // bumping it here invalidates every cookie already out there (password
  // reset, password change, account deletion). See src/lib/session.js.
  sessionEpoch: integer("session_epoch").notNull().default(0),
  // Platform-wide axis, orthogonal to `organizationMembers.role`/`.features`
  // (both scoped to a tenant) — see ROADMAP.md "Admin / backoffice de
  // plataforma". Null for every regular account; see src/lib/platform.js for
  // the values in use and src/db/seed.js for how the first admin is born.
  platformRole: text("platform_role"),
  // Null while the account is usable. Set by the platform admin to revoke
  // access without touching `password_hash` — re-enabling needs nothing
  // else. Checked in `requireUser` (src/lib/auth-guard.js) so a disabled
  // account loses access on its very next request, not just its next
  // login, and at both places that mint a fresh session (`login`,
  // `otp/verify`) so it can't just log back in. See ROADMAP.md "Admin /
  // backoffice de plataforma".
  disabledAt: timestamp("disabled_at"),
  // Null until the first successful sign-in. Stamped by both places that
  // mint a session (`login`, `otp/verify`) — never by `requireUser`, or
  // just holding a cookie open would keep bumping it. Surfaced on the admin
  // users listing so staff can tell an active account from one that never
  // came back after setup.
  lastLoginAt: timestamp("last_login_at"),
});

// The tenant. Every account owns one from signup on (see ROADMAP.md
// "Multi-tenancy") — org-scoped routes can assume it exists.
export const organizations = pgTable("organizations", {
  id: uuid("id").defaultRandom().primaryKey(),
  createdAt: timestamp("created_at").notNull().defaultNow(),
  updatedAt: updatedAt(),
  name: text("name").notNull(),
  slug: text("slug").notNull().unique(),
});

// The user↔organization link, and where authorization lives now: `features`
// moved off `users` because the same person can be on different plans in
// different organizations. `role` is a separate axis — who administers the
// tenant — so an organization on the free plan still has someone able to
// manage it.
export const organizationMembers = pgTable(
  "organization_members",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    createdAt: timestamp("created_at").notNull().defaultNow(),
    updatedAt: updatedAt(),
    organizationId: uuid("organization_id")
      .notNull()
      .references(() => organizations.id, { onDelete: "cascade" }),
    userId: uuid("user_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    // "owner" | "admin" | "member" — see ORGANIZATION_ROLES in
    // src/lib/organizations.js.
    role: text("role").notNull().default("member"),
    // `action:resource` entries (e.g. "read:billing") granted by hand, e.g. a
    // sale made outside Stripe (Pix, boleto). Renamed from `features` (Fase
    // 5.5) once a second writer showed up: the Stripe webhook sync now grants
    // features too, via `plans.features` on the org's active subscription.
    // Without separate columns, a plan-sync write would silently clobber a
    // manual grant. `getMembership`/`getActiveMembership`
    // (src/lib/organization-guard.js) union this with the plan's features
    // into the `features` field every existing caller already reads — this
    // column itself is never touched by billing code, only by a future
    // manual admin grant. See ROADMAP.md "Fase 5.5 — Billing".
    manualFeatures: text("manual_features").array().notNull().default([]),
  },
  (table) => [unique().on(table.organizationId, table.userId)]
);

// A pending invitation. Kept apart from `verification_tokens` because it
// carries an organization and a role, which that table doesn't model — the
// token mechanics (opaque value, only the hash stored) are the same.
export const organizationInvitations = pgTable("organization_invitations", {
  id: uuid("id").defaultRandom().primaryKey(),
  createdAt: timestamp("created_at").notNull().defaultNow(),
  updatedAt: updatedAt(),
  organizationId: uuid("organization_id")
    .notNull()
    .references(() => organizations.id, { onDelete: "cascade" }),
  // Canonical form (trim + lowercase), so it lines up with `users.email`
  // when the invitee accepts.
  email: text("email").notNull(),
  role: text("role").notNull().default("member"),
  tokenHash: text("token_hash").notNull(),
  expiresAt: timestamp("expires_at").notNull(),
  acceptedAt: timestamp("accepted_at"),
  // `set null`, não `cascade`: quem convidou pode excluir a própria conta, e
  // isso não é motivo para o convite pendente sumir — a organização segue
  // existindo e esperando o convidado. Perde-se só o crédito de quem chamou.
  invitedByUserId: uuid("invited_by_user_id").references(() => users.id, {
    onDelete: "set null",
  }),
});

export const verificationTokens = pgTable("verification_tokens", {
  id: uuid("id").defaultRandom().primaryKey(),
  createdAt: timestamp("created_at").notNull().defaultNow(),
  updatedAt: updatedAt(),
  // `cascade`, como em `organization_members`: um token só existe para provar
  // algo sobre um usuário, então sem o usuário ele não tem o que provar. Sem
  // isso, excluir a conta viola a FK — a rota teria de lembrar de limpar esta
  // tabela antes, e qualquer caminho futuro de exclusão teria de lembrar de novo.
  userId: uuid("user_id")
    .notNull()
    .references(() => users.id, { onDelete: "cascade" }),
  tokenHash: text("token_hash").notNull(),
  // "email_confirmation" (opaque link token) or "otp_login" (6-digit code).
  purpose: text("purpose").notNull(),
  expiresAt: timestamp("expires_at").notNull(),
  consumedAt: timestamp("consumed_at"),
  // Wrong guesses against this row. Only the OTP flow writes it: a link token
  // is 32 random bytes and doesn't need a counter, a 6-digit code does. Hits
  // `authConfig.otpMaxAttempts` and the row is consumed — see
  // src/lib/verification-tokens.js.
  attempts: integer("attempts").notNull().default(0),
});

// A subscription tier the admin configures and — when it isn't free —
// syncs to a Stripe Product+Price (see src/lib/plans.js). Never
// hard-deleted: a Stripe Product with price history can't be either, and a
// deactivated plan must keep working for whoever is still on it (see
// `active` below). ROADMAP.md "Fase 5.5 — Billing".
export const plans = pgTable("plans", {
  id: uuid("id").defaultRandom().primaryKey(),
  createdAt: timestamp("created_at").notNull().defaultNow(),
  updatedAt: updatedAt(),
  // Stable machine name, independent from the display `name` — renaming a
  // plan in the admin UI must never break a key-based lookup (the seed
  // script re-running, or a buyer's own code referencing "free"/"premium").
  key: text("key").notNull().unique(),
  name: text("name").notNull(),
  description: text("description"),
  // Cents, not decimal — avoids float rounding and matches Stripe's own
  // `unit_amount` unit. 0 is what decides "free plan, no Stripe object at
  // all" (src/lib/plans.js) — not a separate boolean.
  priceCents: integer("price_cents").notNull().default(0),
  currency: text("currency").notNull().default("brl"),
  // "month" | "year" | null — null only valid when priceCents is 0.
  interval: text("interval"),
  trialDays: integer("trial_days").notNull().default(0),
  // Both null for a free plan; both set together once the plan syncs to
  // Stripe. Prices are immutable in Stripe — changing price/interval creates
  // a *new* Price here and archives the old one, see src/lib/plans.js.
  stripeProductId: text("stripe_product_id"),
  stripePriceId: text("stripe_price_id"),
  // `action:resource` strings this plan grants — same vocabulary as
  // `organizationMembers.manualFeatures`, unioned with it at read time in
  // src/lib/organization-guard.js. Reuses `can()` unmodified.
  features: text("features").array().notNull().default([]),
  // Arbitrary buyer-defined resource keys -> numeric cap, e.g.
  // {"exampleItems": 3}. Absent key or an explicit `null` value both mean
  // "unlimited" — see getLimit() in src/lib/limits.js. This is what lets the
  // template ship generic: a buyer adds whatever resource ("projects",
  // "seats", "storageMb") their product needs without a schema change.
  limits: jsonb("limits").notNull().default({}),
  // Hidden from the tenant upgrade picker and from new-organization
  // assignment when false.
  active: boolean("active").notNull().default(true),
  // Exactly one plan has this set at a time (enforced in src/lib/plans.js,
  // not a DB constraint) — the plan a brand-new organization is assigned to
  // with zero Stripe involvement. See src/lib/organizations.js.
  isDefault: boolean("is_default").notNull().default(false),
  // Admin listing / tenant picker ordering, ascending.
  sortOrder: integer("sort_order").notNull().default(0),
});

// Stripe's own subscription status vocabulary, plus one synthetic value this
// app adds: "free", used only while stripeSubscriptionId is null — an
// organization that has never paid.
export const SUBSCRIPTION_STATUSES = [
  "free",
  "trialing",
  "active",
  "past_due",
  "canceled",
  "incomplete",
  "unpaid",
];

// One row per organization, always — inserted in the same transaction as the
// organization itself (see createOrganizationWithOwner in
// src/lib/organizations.js), so any org-scoped read can assume it exists
// exactly like `organizations` itself.
export const subscriptions = pgTable("subscriptions", {
  id: uuid("id").defaultRandom().primaryKey(),
  createdAt: timestamp("created_at").notNull().defaultNow(),
  updatedAt: updatedAt(),
  // One subscription per org — upgrade/downgrade mutates this row (and the
  // underlying Stripe subscription), never creates a second one.
  organizationId: uuid("organization_id")
    .notNull()
    .unique()
    .references(() => organizations.id, { onDelete: "cascade" }),
  // No onDelete override (Postgres default RESTRICT): a plan referenced by a
  // live subscription can't be hard-deleted — consistent with plans never
  // being hard-deleted from the admin UI at all.
  planId: uuid("plan_id")
    .notNull()
    .references(() => plans.id),
  // Null until the org's first real Checkout — the Free plan never has one.
  stripeCustomerId: text("stripe_customer_id"),
  stripeSubscriptionId: text("stripe_subscription_id").unique(),
  // See SUBSCRIPTION_STATUSES above.
  status: text("status").notNull().default("free"),
  currentPeriodEnd: timestamp("current_period_end"),
  cancelAtPeriodEnd: boolean("cancel_at_period_end").notNull().default(false),
  trialEndsAt: timestamp("trial_ends_at"),
});

// Webhook idempotency log. Stripe delivers at-least-once, not exactly-once
// (timeouts, manual redelivery from the dashboard), so a handler that isn't
// idempotent will eventually double-apply an event. The insert with
// `onConflictDoNothing` on `stripeEventId` *is* the idempotency check — see
// POST /api/webhooks/stripe. Write-once, never updated — no `updatedAt`.
export const stripeEvents = pgTable("stripe_events", {
  id: uuid("id").defaultRandom().primaryKey(),
  createdAt: timestamp("created_at").notNull().defaultNow(),
  stripeEventId: text("stripe_event_id").notNull().unique(),
  type: text("type").notNull(),
});
