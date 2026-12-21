ALTER TABLE "try_on_trial" ADD COLUMN IF NOT EXISTS "limit" INTEGER NOT NULL DEFAULT 3;

CREATE TABLE "store" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "name" TEXT NOT NULL,
    "website" TEXT,
    "inventory_key_hash" TEXT
);

ALTER TABLE "inventory_item"
    ADD COLUMN "store_id" TEXT,
    ADD COLUMN "sku" TEXT,
    ADD COLUMN "quantity" INTEGER NOT NULL DEFAULT 0,
    ADD CONSTRAINT "inventory_item_quantity_check" CHECK ("quantity" >= 0),
    ADD CONSTRAINT "inventory_item_store_id_fkey"
        FOREIGN KEY ("store_id") REFERENCES "store"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

CREATE UNIQUE INDEX "inventory_item_store_id_sku_key" ON "inventory_item"("store_id", "sku");
