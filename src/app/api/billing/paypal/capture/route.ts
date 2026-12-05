import { NextResponse } from "next/server";
import { z } from "zod";

import { requireWriteSession } from "@/server/auth/api-access";
import { BillingCheckoutError, billingActor, confirmBillingPayPal } from "@/server/billing/checkout-service";
import { withApiTrace } from "@/server/observability/api-wrapper";
import { enforceOrgRateLimit, rateLimitBlockedResponse } from "@/server/security/rate-limit";

export const POST = withApiTrace({ subsystem: "billing", operation: "paypal.capture" }, async function POST(request: Request) {
  const auth = await requireWriteSession();
  if (!auth.ok) return auth.response;
  const actor = billingActor(auth.session);
  if (!actor) return NextResponse.json({ error: "An organization owner is required." }, { status: 403 });
  if (request.headers.get("content-type")?.split(";")[0] !== "application/json") {
    return NextResponse.json({ error: "Use application/json." }, { status: 415 });
  }
  const input = z.object({ orderId: z.string().min(1).max(100) }).safeParse(await request.json().catch(() => null));
  if (!input.success) return NextResponse.json({ error: "Invalid order reference." }, { status: 400 });
  const limit = await enforceOrgRateLimit(auth.session, { namespace: "billing:paypal-capture", limit: 12, windowMs: 60 * 60_000 });
  if (!limit.allowed) return rateLimitBlockedResponse(limit, "Please wait before checking the payment again.");
  try {
    const order = await confirmBillingPayPal(actor, input.data.orderId);
    return NextResponse.json({ status: order.status });
  } catch (error) {
    if (error instanceof BillingCheckoutError) return NextResponse.json({ error: error.message }, { status: error.status });
    throw error;
  }
});
