import { NextResponse } from "next/server";
import { z } from "zod";

import { requireWriteSession } from "@/server/auth/api-access";
import { BillingCheckoutError, billingActor, startBillingCheckout } from "@/server/billing/checkout-service";
import { stripeTestWallets } from "@/server/billing/payment-gateway";
import { withApiTrace } from "@/server/observability/api-wrapper";
import { enforceOrgRateLimit, rateLimitBlockedResponse } from "@/server/security/rate-limit";

const checkout = z.object({
  plan: z.enum(["pro", "scale"]),
  provider: z.enum(["stripe", "paypal"]),
  locale: z.enum(["zh-CN", "en"]),
  testWallet: z.enum(stripeTestWallets).optional(),
});

export const POST = withApiTrace({ subsystem: "billing", operation: "checkout.start" }, async function POST(request: Request) {
  const auth = await requireWriteSession();
  if (!auth.ok) return auth.response;
  const actor = billingActor(auth.session);
  if (!actor) return NextResponse.json({ error: "An organization owner is required." }, { status: 403 });
  if (request.headers.get("content-type")?.split(";")[0] !== "application/json") {
    return NextResponse.json({ error: "Use application/json." }, { status: 415 });
  }
  const input = checkout.safeParse(await request.json().catch(() => null));
  if (!input.success) return NextResponse.json({ error: "Invalid checkout request." }, { status: 400 });
  const limit = await enforceOrgRateLimit(auth.session, { namespace: "billing:checkout", limit: 12, windowMs: 60 * 60_000 });
  if (!limit.allowed) return rateLimitBlockedResponse(limit, "Please wait before creating another checkout.");
  try {
    return NextResponse.json(await startBillingCheckout(actor, input.data.plan, input.data.provider, input.data.locale, input.data.testWallet));
  } catch (error) {
    if (error instanceof BillingCheckoutError) return NextResponse.json({ error: error.message }, { status: error.status });
    throw error;
  }
});
