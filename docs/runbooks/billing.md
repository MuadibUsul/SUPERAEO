# Payment operations

Organization owners can buy 30 days of Pro or Scale from **Plans & billing** in the workspace. The server sets each provider's currency and price. A confirmed payment starts the pass, and another purchase extends the same tier. The highest active tier applies. Project and audit limits use the active tier. A pass expires on its stated date and can be purchased again.

## Configure checkout

1. Apply the billing database migration and set `APP_BASE_URL` to the public application origin. Live checkout requires HTTPS. A loopback HTTP origin works for local test return links.
2. Set `BILLING_MODE=test` and configure the providers below. Keep keys and signing secrets in the deployment secret store.
3. Complete a hosted sandbox Checkout and refund for each wallet. Verify the sandbox pass opens and closes. The live plan and usage quotas stay independent.
4. Once both wallet flows are accepted and merchant eligibility is confirmed, register the live HTTPS callback, install the live credentials, set `BILLING_MODE=live`, and restart the web service. Verify callback reachability and delivery.

The shared VPS reads runtime settings from `/home/deploy/aeo/deploy/.env`. Restrict file permissions to the deployment account. GitHub Actions `APP_BASE_URL` is a public build variable for canonical URLs and should match the runtime origin. The deployment checks runtime billing configuration before replacing the web service and probes each configured HTTPS callback after startup.

### Stripe

- Set `STRIPE_SECRET_KEY` and `STRIPE_WEBHOOK_SECRET` for the selected mode.
- Configure `POST /api/billing/webhooks/stripe` for snapshot events on API version `2026-11-18.endive`. Subscribe to `checkout.session.completed`, `checkout.session.async_payment_succeeded`, `checkout.session.async_payment_failed`, `checkout.session.expired`, `charge.succeeded`, `charge.refunded`, `charge.dispute.closed`, `refund.created`, `refund.updated`, and `refund.failed`.
- Enable eligible payment methods in the Stripe Dashboard. WeChat Pay has an account-country and B2C restriction. Its published mapping lists USD for US accounts and CNY for eligible countries. The default Stripe quote is USD. To use CNY, set `STRIPE_CHECKOUT_CURRENCY=CNY` and specify both merchant-approved prices in fen through `STRIPE_CNY_PRO_PRICE_MINOR` and `STRIPE_CNY_SCALE_PRICE_MINOR`. PayPal retains its USD quote.
- Run `npx tsx scripts/check-stripe-go-live.mts` with the selected environment's credentials. The read-only check validates the key's account, currency and wallet configuration. Set `STRIPE_EXPECTED_ACCOUNT_ID` to the verified live account ID before live preflight. Add `--check-callback` after registering the endpoint and starting the app. This checks public reachability and live event subscriptions. A signed delivery is still needed to verify the correct signing secret.

[Stripe Alipay eligibility](https://docs.stripe.com/payments/alipay) · [Stripe WeChat Pay eligibility](https://docs.stripe.com/payments/wechat-pay) · [Stripe webhook setup](https://docs.stripe.com/webhooks)

#### Wallet sandbox acceptance

1. In the Stripe sandbox, enable the wallet methods. To isolate them, create a sandbox payment method configuration per wallet and enter the IDs in `STRIPE_TEST_ALIPAY_CONFIGURATION` and `STRIPE_TEST_WECHAT_PAY_CONFIGURATION`. This exposes separate test buttons on the billing page. Normal checkout still uses Stripe’s dynamic methods.
2. For local testing, run the Stripe CLI listener with `stripe listen --forward-to http://127.0.0.1:3126/api/billing/webhooks/stripe`. Store its signing secret in the test environment, then start the app. Use the signing secret from the registered endpoint when using a public staging URL.
3. Log in as a test organization owner and open an Alipay test Checkout from **Plans & billing**. Complete authorization in Stripe’s test flow. Repeat with WeChat Pay by scanning the sandbox QR code with a regular QR reader and authorizing on Stripe’s test page.
4. Verify both order references, the actual payment method, financial movement and sandbox access period. Check that the live plan stays unchanged. A generic simulated Stripe event does not substitute for a checkout tied to a real CIP order.
5. Refund both sandbox payments from Stripe Dashboard. A pending or failed refund leaves the order balance and access alone. When the provider confirms the refund succeeded, verify the ledger adjustment and confirm that a fully refunded sandbox pass no longer provides access. Keep the CIP and Stripe order references as acceptance evidence.

[Alipay Checkout sandbox](https://docs.stripe.com/payments/alipay/accept-a-payment?payment-ui=checkout#test-your-integration) · [WeChat Pay Checkout sandbox](https://docs.stripe.com/payments/wechat-pay/accept-a-payment?payment-ui=checkout#test-your-integration)

### PayPal

- Set `PAYPAL_TEST_CLIENT_ID`, `PAYPAL_TEST_CLIENT_SECRET`, and `PAYPAL_TEST_WEBHOOK_ID` for sandbox. Use the corresponding `PAYPAL_LIVE_` variables for production.
- Register `POST /api/billing/webhooks/paypal` with the same PayPal application. Subscribe to `CHECKOUT.ORDER.APPROVED`, `CHECKOUT.PAYMENT-APPROVAL.REVERSED`, `PAYMENT.CAPTURE.COMPLETED`, `PAYMENT.CAPTURE.DENIED`, `PAYMENT.CAPTURE.REFUNDED`, and `PAYMENT.CAPTURE.REVERSED`.
- The approved callback triggers capture. A payer who returns to the workspace can also complete their approved order from the billing page. Both paths use the same provider capture key.

[PayPal Orders](https://developer.paypal.com/api/orders/v2/) · [PayPal webhook integration](https://developer.paypal.com/api/rest/webhooks/rest/)

## Reconcile orders and revenue

Open **Administration → Billing & analytics** to review order status and payment activity. The default view shows live orders. Reports group cash movements by UTC date and currency. Net collections are captures less recorded refunds and reversals, before processing fees or taxes. Checkout conversion compares paid orders with the checkout cohort started in the selected window.

Issue a refund in the provider’s merchant console. Stripe can process wallet refunds asynchronously. Its authenticated refund list is reconciled using succeeded refund objects. A verified partial refund records the adjustment while keeping access. A verified full refund or lost dispute removes the affected pass. A separate active pass or an operator-assigned plan can still confer access.

If a completed payment is missing locally, check that the webhook is enabled for the same merchant and mode. Inspect the provider’s event delivery response and resend the signed event from its dashboard. Events and financial movements are recorded with stable references so replays preserve the original charge and access period.
