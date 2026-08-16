// Product-identity-level billing defaults — env vars are per-environment
// (STRIPE_SECRET_KEY, STRIPE_WEBHOOK_SECRET), this is per-product and
// versioned with the code, same boundary as src/config/auth.js.
export const billingConfig = {
  // Default trial length pre-filled in the admin plan form. 0 = no trial.
  defaultTrialDays: 0,
  // ISO 4217, lowercase (Stripe's own convention) — pre-selected in the
  // admin plan form's currency field.
  defaultCurrency: "brl",
  // Informational only — the copy shown on the tenant /billing page when a
  // subscription is "past_due", explaining roughly how long there is before
  // Stripe's own retry schedule gives up and cancels the subscription. Does
  // not drive any timer in code; the actual cadence is configured in the
  // Stripe Dashboard under "Smart Retries".
  paymentFailedGraceDays: 7,
};
