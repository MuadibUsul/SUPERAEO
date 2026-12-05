export type BillingMode = "test" | "live";
export type BillingProvider = "stripe" | "paypal";
export type CheckoutCurrency = "USD" | "CNY";
export const stripeTestWallets = ["alipay", "wechat_pay"] as const;
export type StripeTestWallet = typeof stripeTestWallets[number];

export type CheckoutInput = {
  orderId: string;
  title: string;
  amountMinor: number;
  currency: CheckoutCurrency;
  successUrl: string;
  cancelUrl: string;
  mode: BillingMode;
  testWallet?: StripeTestWallet;
};

export type HostedCheckout = { providerOrderId: string; checkoutUrl: string };

export type PaymentEvent = {
  id: string;
  kind: "paid" | "failed" | "refund" | "reversed" | "approved";
  occurredAt: Date;
  mode: BillingMode;
  orderId?: string;
  providerOrderId?: string;
  paymentId?: string;
  amountMinor?: number;
  currency?: string;
  paymentMethod?: string;
  /** When present, amountMinor is for one refund. Otherwise it is cumulative. */
  refundId?: string;
};
