CREATE TABLE IF NOT EXISTS "try_on_meter_session" (
  "id" TEXT PRIMARY KEY,
  "subject" TEXT NOT NULL,
  "started_at" TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  "provider_id" TEXT,
  "reserved_ms" INTEGER NOT NULL,
  "used_ms" INTEGER
);
CREATE INDEX IF NOT EXISTS "try_on_meter_subject_started" ON "try_on_meter_session" ("subject", "started_at");
CREATE UNIQUE INDEX IF NOT EXISTS "try_on_meter_one_open" ON "try_on_meter_session" ("subject") WHERE "used_ms" IS NULL;
