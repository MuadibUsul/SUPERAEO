-- CreateEnum
CREATE TYPE "BillingProvider" AS ENUM ('stripe', 'paypal');

-- CreateEnum
CREATE TYPE "BillingMode" AS ENUM ('test', 'live');

-- CreateEnum
CREATE TYPE "BillingOrderStatus" AS ENUM ('pending', 'failed', 'paid', 'partially_refunded', 'refunded', 'disputed');

-- CreateEnum
CREATE TYPE "BillingMovementKind" AS ENUM ('charge', 'refund', 'reversal');

-- CreateTable
CREATE TABLE "billing_orders" (
    "id" TEXT NOT NULL,
    "organization_id" TEXT NOT NULL,
    "created_by" TEXT NOT NULL,
    "plan" "OrganizationPlan" NOT NULL,
    "provider" "BillingProvider" NOT NULL,
    "mode" "BillingMode" NOT NULL,
    "status" "BillingOrderStatus" NOT NULL DEFAULT 'pending',
    "amount_minor" INTEGER NOT NULL,
    "currency" TEXT NOT NULL,
    "refunded_minor" INTEGER NOT NULL DEFAULT 0,
    "provider_order_id" TEXT,
    "provider_payment_id" TEXT,
    "checkout_url" TEXT,
    "payment_method" TEXT,
    "paid_at" TIMESTAMP(3),
    "refunded_at" TIMESTAMP(3),
    "grant_from" TIMESTAMP(3),
    "grant_until" TIMESTAMP(3),
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "billing_orders_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "billing_movements" (
    "id" TEXT NOT NULL,
    "order_id" TEXT NOT NULL,
    "provider" "BillingProvider" NOT NULL,
    "mode" "BillingMode" NOT NULL,
    "currency" TEXT NOT NULL,
    "kind" "BillingMovementKind" NOT NULL,
    "amount_minor" INTEGER NOT NULL,
    "reference" TEXT NOT NULL,
    "occurred_at" TIMESTAMP(3) NOT NULL,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "billing_movements_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "billing_events" (
    "id" TEXT NOT NULL,
    "order_id" TEXT NOT NULL,
    "provider" "BillingProvider" NOT NULL,
    "mode" "BillingMode" NOT NULL,
    "external_id" TEXT NOT NULL,
    "kind" TEXT NOT NULL,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "billing_events_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "billing_orders_organization_id_mode_status_grant_until_idx" ON "billing_orders"("organization_id", "mode", "status", "grant_until");

-- CreateIndex
CREATE INDEX "billing_orders_mode_created_at_idx" ON "billing_orders"("mode", "created_at");

-- CreateIndex
CREATE UNIQUE INDEX "billing_orders_provider_mode_provider_order_id_key" ON "billing_orders"("provider", "mode", "provider_order_id");

-- CreateIndex
CREATE UNIQUE INDEX "billing_orders_provider_mode_provider_payment_id_key" ON "billing_orders"("provider", "mode", "provider_payment_id");

-- CreateIndex
CREATE INDEX "billing_movements_mode_occurred_at_idx" ON "billing_movements"("mode", "occurred_at");

-- CreateIndex
CREATE UNIQUE INDEX "billing_movements_order_id_kind_reference_key" ON "billing_movements"("order_id", "kind", "reference");

-- CreateIndex
CREATE INDEX "billing_events_order_id_idx" ON "billing_events"("order_id");

-- CreateIndex
CREATE UNIQUE INDEX "billing_events_provider_mode_external_id_key" ON "billing_events"("provider", "mode", "external_id");

-- AddForeignKey
ALTER TABLE "billing_orders" ADD CONSTRAINT "billing_orders_organization_id_fkey" FOREIGN KEY ("organization_id") REFERENCES "organizations"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "billing_movements" ADD CONSTRAINT "billing_movements_order_id_fkey" FOREIGN KEY ("order_id") REFERENCES "billing_orders"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "billing_events" ADD CONSTRAINT "billing_events_order_id_fkey" FOREIGN KEY ("order_id") REFERENCES "billing_orders"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
