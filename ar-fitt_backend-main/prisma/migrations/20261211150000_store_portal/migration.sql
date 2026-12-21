ALTER TABLE "store"
    ADD COLUMN "login_email" TEXT,
    ADD COLUMN "login_password_hash" TEXT,
    ADD COLUMN "login_version" TEXT;

CREATE UNIQUE INDEX "store_login_email_key" ON "store"("login_email");
CREATE INDEX "inventory_item_store_id_id_idx" ON "inventory_item"("store_id", "id");

CREATE TABLE "store_session" (
    "token_hash" TEXT PRIMARY KEY,
    "store_id" TEXT NOT NULL REFERENCES "store"("id") ON DELETE CASCADE ON UPDATE CASCADE,
    "login_version" TEXT NOT NULL,
    "expires_at" TIMESTAMP(3) NOT NULL
);

CREATE INDEX "store_session_store_id_expires_at_idx" ON "store_session"("store_id", "expires_at");

CREATE TABLE "store_customer" (
    "store_id" TEXT NOT NULL REFERENCES "store"("id") ON DELETE RESTRICT ON UPDATE CASCADE,
    "email" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "phone" TEXT NOT NULL,
    "last_order_at" TIMESTAMP(3) NOT NULL,
    PRIMARY KEY ("store_id", "email")
);

CREATE INDEX "store_customer_store_id_last_order_at_email_idx"
    ON "store_customer"("store_id", "last_order_at", "email");
