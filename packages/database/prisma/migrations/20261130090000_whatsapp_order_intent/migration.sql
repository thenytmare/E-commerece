-- WhatsApp order intent capture, plus a distinct provider for manually
-- logged WhatsApp sales (kept apart from MANUAL_MPESA/CASH_ON_DELIVERY so
-- WhatsApp-channel sales can be reported on their own).

-- AlterEnum
ALTER TYPE "PaymentProvider" ADD VALUE 'WHATSAPP_MANUAL';

-- CreateTable
CREATE TABLE "whatsapp_order_intents" (
    "id" TEXT NOT NULL,
    "product_id" TEXT NOT NULL,
    "variant_id" TEXT,
    "price" DECIMAL(12,2) NOT NULL,
    "consent_version" TEXT,
    "meta_tracking_consent" BOOLEAN NOT NULL DEFAULT false,
    "fbp" TEXT,
    "fbc" TEXT,
    "fbclid" TEXT,
    "gclid" TEXT,
    "utm_source" TEXT,
    "utm_medium" TEXT,
    "utm_campaign" TEXT,
    "utm_term" TEXT,
    "utm_content" TEXT,
    "landing_page_url" TEXT,
    "client_ip" TEXT,
    "user_agent" TEXT,
    "claimed_by_order_id" TEXT,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "whatsapp_order_intents_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "whatsapp_order_intents_claimed_by_order_id_key" ON "whatsapp_order_intents"("claimed_by_order_id");

-- CreateIndex
CREATE INDEX "whatsapp_order_intents_product_id_claimed_by_order_id_crea_idx" ON "whatsapp_order_intents"("product_id", "claimed_by_order_id", "created_at");

-- CreateIndex
CREATE INDEX "whatsapp_order_intents_created_at_idx" ON "whatsapp_order_intents"("created_at");

-- AddForeignKey
ALTER TABLE "whatsapp_order_intents" ADD CONSTRAINT "whatsapp_order_intents_product_id_fkey" FOREIGN KEY ("product_id") REFERENCES "products"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "whatsapp_order_intents" ADD CONSTRAINT "whatsapp_order_intents_variant_id_fkey" FOREIGN KEY ("variant_id") REFERENCES "product_variants"("id") ON DELETE SET NULL ON UPDATE CASCADE;
