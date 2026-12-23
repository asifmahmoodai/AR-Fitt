import assert from "node:assert/strict";
import { test } from "node:test";
import { mkdtemp, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { AdminUserController } from "../adapters/express/controllers/AdminUserController.js";
import { IntegrationSettings, integrationStatus, iosRelease } from "../infra/config/environment/IntegrationSettings.js";

test("admin user data separates guests, stale flags, and paid accounts", async () => {
  const prisma = { user_subscription: { async findMany(query) {
    assert.deepEqual(query.where.user_id.in, ["stale", "paid", "legacy", "admin"]);
    return [
      { user_id: "paid", subscription_id: "sub_Paid123" },
      { user_id: "legacy", subscription_id: "sub_" },
    ];
  } } };
  const asUser = (id, email, is_subscribed, role = "user") => ({ id, email, is_subscribed, role });
  const users = await new AdminUserController(prisma).userViews([
    asUser("guest", "guest@example.com", true),
    asUser("stale", "person1@example.com", true),
    asUser("paid", "person2@example.com", true),
    asUser("legacy", "person3@example.com", true),
    asUser("admin", "admin@arfitt.com", true, "admin"),
    asUser("member", "person4@example.com", false),
  ]);
  assert.deepEqual(users.map(user => [user.isGuest, user.isSubscribed]), [
    [true, false], [false, false], [false, true], [false, false], [false, false], [false, false],
  ]);
  assert.ok(users.every(user => !("tryOnLimit" in user)));
});

test("settings persist independent changes and return status without secrets", async t => {
  const directory = await mkdtemp(join(tmpdir(), "arfitt-settings-test-"));
  t.after(() => rm(directory, { recursive: true, force: true }));
  const file = join(directory, "integrations.json");
  const store = new IntegrationSettings(file);
  await Promise.all([
    store.update({ OPENAI_API_KEY: "sk-test-openai", IKAWN_API_KEY: "ik_test_example" }, {}),
    store.update({ SMTP_HOST: "smtp.example.com", SMTP_PASSWORD: "mail-secret", RECOVERY_EMAIL_SENDER: "recovery@example.com" }, {}),
  ]);
  const persisted = await new IntegrationSettings(file).read();
  assert.equal(persisted.OPENAI_API_KEY, "sk-test-openai");
  assert.equal(persisted.SMTP_PASSWORD, "mail-secret");
  const status = integrationStatus(persisted, { ...persisted, SMTP_PORT: 465, SMTP_USER: "mailbox@example.com" });
  assert.equal(status.recoverySender, "recovery@example.com");
  assert.equal(status.openAIConfigured && status.ikawnConfigured && status.smtpConfigured, true);
  assert.doesNotMatch(JSON.stringify(status), /sk-test-openai|ik_test_example|mail-secret/);
  assert.throws(() => store.update({ IKAWN_DASHBOARD_URL: "https://platform.ikawn.com.evil.test/" }), { status: 400 });
  await assert.rejects(store.update({ SMTP_HOST: "smtp.other.example" }), { status: 400 });
});

test("iPhone release settings accept Apple install links and support unpublishing", async t => {
  const directory = await mkdtemp(join(tmpdir(), "arfitt-ios-release-"));
  t.after(() => rm(directory, { recursive: true, force: true }));
  const file = join(directory, "settings.json");
  const store = new IntegrationSettings(file);
  const listing = "https://apps.apple.com/gb/app/arfitt/id123456789";
  const invite = "https://testflight.apple.com/join/Abc12345";
  for (const badUrl of [
    "javascript:alert(1)",
    "https://apps.apple.com.other.example/gb/app/arfitt/id123456789",
    "https://apps.apple.com:8443/gb/app/arfitt/id123456789",
    "https://testflight.apple.com/",
  ]) {
    assert.throws(() => store.update({ IOS_APP_RELEASE_URL: badUrl }), { status: 400 });
  }
  await store.update({ IOS_APP_RELEASE_URL: listing });
  assert.deepEqual(iosRelease((await new IntegrationSettings(file).read()).IOS_APP_RELEASE_URL), {
    url: listing, channel: "app-store",
  });
  await store.update({ IOS_APP_RELEASE_URL: invite, IOS_APP_RELEASE_VERSION: " 1.2.0 " });
  const saved = await new IntegrationSettings(file).read();
  assert.deepEqual(iosRelease(saved.IOS_APP_RELEASE_URL, saved.IOS_APP_RELEASE_VERSION), {
    url: invite, channel: "testflight", version: "1.2.0",
  });
  await store.update({ IOS_APP_RELEASE_URL: "" });
  assert.equal(iosRelease((await new IntegrationSettings(file).read()).IOS_APP_RELEASE_URL), null);
});

test("integration settings discard previous body scan model overrides", async t => {
  const directory = await mkdtemp(join(tmpdir(), "arfitt-old-model-setting-"));
  t.after(() => rm(directory, { recursive: true, force: true }));
  const file = join(directory, "settings.json");
  await writeFile(file, JSON.stringify({ BODY_SCAN_OPENAI_MODEL: "gpt-6.3-astra", RECOVERY_EMAIL_SENDER: "reset@example.com" }));
  const store = new IntegrationSettings(file);
  assert.deepEqual(await store.read(), { RECOVERY_EMAIL_SENDER: "reset@example.com" });
  assert.throws(() => store.update({ BODY_SCAN_OPENAI_MODEL: "gpt-6.3-astra" }), { status: 400 });
});
