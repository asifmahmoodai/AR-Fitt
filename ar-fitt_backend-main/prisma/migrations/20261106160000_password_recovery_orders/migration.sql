CREATE TABLE "password_reset" (
  "token_hash" TEXT PRIMARY KEY,
  "user_email" TEXT NOT NULL,
  "expires_at" TIMESTAMP(3) NOT NULL,
  "used_at" TIMESTAMP(3),
  "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP
);
CREATE INDEX "password_reset_user_email_created_at_idx" ON "password_reset"("user_email", "created_at");
CREATE TABLE "shop_order" (
  "id" TEXT PRIMARY KEY, "user_id" TEXT NOT NULL,
  "customer_name" TEXT NOT NULL, "customer_email" TEXT NOT NULL,
  "address" TEXT NOT NULL, "phone" TEXT NOT NULL, "items" JSONB NOT NULL,
  "total_minor" INTEGER NOT NULL, "currency" TEXT NOT NULL DEFAULT 'GBP',
  "status" TEXT NOT NULL DEFAULT 'pending', "carrier" TEXT NOT NULL DEFAULT '',
  "tracking_number" TEXT NOT NULL DEFAULT '', "estimated_delivery" DATE,
  "version" INTEGER NOT NULL DEFAULT 0,
  "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "modified_at" TIMESTAMP(3) NOT NULL
);
CREATE INDEX "shop_order_user_id_created_at_idx" ON "shop_order"("user_id", "created_at");
CREATE INDEX "shop_order_status_created_at_idx" ON "shop_order"("status", "created_at");
CREATE TABLE "shop_order_event" (
  "id" TEXT PRIMARY KEY, "order_id" TEXT NOT NULL,
  "status" TEXT NOT NULL, "note" TEXT NOT NULL DEFAULT '',
  "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "shop_order_event_order_id_fkey" FOREIGN KEY ("order_id") REFERENCES "shop_order"("id") ON DELETE CASCADE ON UPDATE CASCADE
);
CREATE INDEX "shop_order_event_order_id_created_at_idx" ON "shop_order_event"("order_id", "created_at");
