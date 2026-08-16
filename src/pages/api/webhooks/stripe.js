import { constructWebhookEvent } from "@/lib/stripe-client";
import {
  isNewStripeEvent,
  handleCheckoutCompleted,
  handleSubscriptionUpsert,
  handleSubscriptionDeleted,
  handlePaymentFailed,
} from "@/lib/billing";

// Signature verification needs the *raw* request body, not Next's parsed
// JSON — this is the one route in the app that opts out of the body parser.
export const config = {
  api: { bodyParser: false },
};

function readRawBody(req) {
  return new Promise((resolve, reject) => {
    const chunks = [];
    req.on("data", (chunk) => chunks.push(chunk));
    req.on("end", () => resolve(Buffer.concat(chunks)));
    req.on("error", reject);
  });
}

const HANDLERS = {
  "checkout.session.completed": handleCheckoutCompleted,
  "customer.subscription.created": handleSubscriptionUpsert,
  "customer.subscription.updated": handleSubscriptionUpsert,
  "customer.subscription.deleted": handleSubscriptionDeleted,
  "invoice.payment_failed": handlePaymentFailed,
};

export default async function handler(req, res) {
  if (req.method !== "POST") {
    res.status(405).json({ error: "Method not allowed" });
    return;
  }

  const rawBody = await readRawBody(req);
  const signature = req.headers["stripe-signature"];

  let event;
  try {
    event = constructWebhookEvent(
      rawBody,
      signature,
      process.env.STRIPE_WEBHOOK_SECRET
    );
  } catch {
    res.status(400).json({ error: "Invalid signature" });
    return;
  }

  // Stripe delivers at-least-once — a retried event must not double-apply.
  // See isNewStripeEvent (src/lib/billing.js).
  const isNew = await isNewStripeEvent(event);
  if (!isNew) {
    res.status(200).json({ status: "already_processed" });
    return;
  }

  const eventHandler = HANDLERS[event.type];
  if (eventHandler) {
    await eventHandler(event);
  }

  res.status(200).json({ status: "ok" });
}
