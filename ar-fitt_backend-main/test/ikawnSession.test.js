import { CommonConstants } from "../infra/utils/common/Constants.js";
import assert from "node:assert/strict";
import test from "node:test";
import { AdminProductController } from "../adapters/express/controllers/AdminProductController.js";
import { TryOnController } from "../adapters/express/controllers/TryOnController.js";

function response() {
  return {
    code: 200, headers: {}, body: undefined,
    status(code) { this.code = code; return this; },
    set(name, value) { this.headers[name] = value; return this; },
    json(body) { this.body = body; return this; },
  };
}

function controller(isSubscribed, key = "server-key") {
  const instance = new TryOnController({
    config: { IKAWN_API_KEY: key },
    prisma: {
      user: { findUnique: async () => ({ is_verified: true, is_subscribed: isSubscribed }) },
      inventory_item: { findUnique: async () => ({ imageUrls: [{ image_url: "shirt.jpg" }] }) },
    },
  });
  instance.meter = {
    memberWindow: async () => ({ start: new Date(0), total: 600000 }),
    reserve: async () => ({ remaining: 120000 }),
    track: async () => {},
    close: async () => {},
  };
  return instance;
}

function request(userId, key = "connection-0001") {
  return { userId, params: { productId: "shirt" }, headers: { "idempotency-key": key }, body: { queue: true } };
}

test("refuses cloud sessions for non-subscribers and when provider configuration is missing", async t => {
  const fetch = t.mock.method(globalThis, "fetch", () => { throw new Error("unexpected upstream request"); });
  const denied = response(), disabled = response();
  await controller(false).createMirrorSession(request("trial"), denied);
  await controller(true, "").createMirrorSession(request("subscriber"), disabled);
  assert.equal(denied.code, 402);
  assert.equal(disabled.code, 503);
  assert.equal(fetch.mock.callCount(), 0);
});

test("passes a queued response through with scoped idempotency and limits repeat allocations", async t => {
  const upstream = { status: "queued", session_id: "session", session_token: "scoped-token" };
  const fetch = t.mock.method(globalThis, "fetch", async () => Response.json(upstream, { status: 202 }));
  const route = controller(true);
  const subjects = new Set();
  route.meter.reserve = async (_id, subject) => {
    if (subjects.has(subject)) return { busy: true };
    subjects.add(subject);
    return { remaining: 120000 };
  };
  const first = response(), limited = response(), other = response();
  await route.createMirrorSession(request("first"), first);
  await route.createMirrorSession(request("first", "another-connection"), limited);
  await route.createMirrorSession(request("second"), other);
  assert.equal(first.code, 202);
  assert.equal(first.headers["Cache-Control"], "no-store");
  assert.deepEqual(first.body, { ...upstream, arfitt_remaining_ms: 120000 });
  assert.equal(limited.code, 409);
  assert.equal(fetch.mock.callCount(), 2);
  const [[url, init], [, otherInit]] = fetch.mock.calls.map(call => call.arguments);
  assert.equal(url, "https://api.ikawn.com/v1/sessions");
  assert.equal(init.headers.Authorization, "Bearer server-key");
  assert.notEqual(init.headers["Idempotency-Key"], otherInit.headers["Idempotency-Key"]);
  assert.deepEqual(JSON.parse(init.body), { capability: "tryon", queue: true });
});

test("accepts a replayed active personal session and rejects an ended receipt", async t => {
  const route = controller(true);
  const lookup = t.mock.method(route.prisma.inventory_item, "findUnique");
  const active = { id: "active-session", status: "active", connection: { session_token: "scoped-token" } };
  const fetch = t.mock.method(globalThis, "fetch", async () => Response.json(active, { status: 200 }));
  const personal = { ...request("personal-active"), params: {} };
  const result = response();
  await route.createMirrorSession(personal, result);
  assert.equal(lookup.mock.callCount(), 0);
  assert.equal(result.code, 200);
  assert.deepEqual(result.body, { ...active, arfitt_remaining_ms: 120000 });

  fetch.mock.mockImplementation(async () => Response.json({ status: "ended" }, { status: 200 }));
  const ended = response();
  await route.createMirrorSession({ ...personal, userId: "personal-ended" }, ended);
  assert.equal(ended.code, 409);
  assert.equal(ended.body.code, "cloud_session_ended");
});

test("cleans the authenticated user's garment with OpenAI and returns its image", async t => {
  const route = controller(true);
  route.openAIKey = "openai-server-key";
  const input = Buffer.from("iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+jP1sAAAAASUVORK5CYII=", "base64");
  const upstream = t.mock.method(globalThis, "fetch", async () =>
    Response.json({ data: [{ b64_json: "d2VicA==" }] }));
  const result = response();
  const raw = new Request("http://localhost/try-on/personal/clean-garment", { method: "POST", body: input });
  await route.cleanGarmentPhoto({ userId: "personal-clean", raw }, result);
  assert.equal(result.code, 200);
  assert.equal(result.headers["Cache-Control"], "no-store");
  assert.deepEqual(result.body, { image: "d2VicA==" });
  const [url, init] = upstream.mock.calls[0].arguments;
  assert.equal(url, "https://api.openai.com/v1/images/edits");
  assert.equal(init.headers.Authorization, "Bearer openai-server-key");
  assert.equal(init.body.get("image").type, "image/png");
  assert.equal(init.body.get("model"), "gpt-image-2.6-flare");
  assert.equal(init.body.get("output_format"), "webp");
  assert.match(init.body.get("prompt"), /front-facing flat-lay/);
  assert.match(init.body.get("prompt"), /without changing their number, spacing, width or colors/);
});

test("admin keeps the old photo if cleanup fails and publishes only the cleaned WebP on success", async t => {
  const operations = [];
  let item = { name: "Black Wool Beanie", category: { name: "Hats" } };
  const product = new AdminProductController({
    inventory_item: { findUnique: async () => item },
    inventory_item_image_url: {
      findFirst: async () => ({ id: "image", image_url: "old.jpg" }),
      update: async ({ data }) => { operations.push("publish"); return data; },
    },
  }, null, {
    put: async (key, bytes, options) => {
      operations.push("store");
      assert.match(key, /\.webp$/);
      assert.equal(bytes.toString(), "cleaned");
      assert.equal(options.httpMetadata.contentType, "image/webp");
    },
    delete: async key => { operations.push("delete:" + key); },
  }, "openai-server-key");
  const png = Buffer.from("iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+jP1sAAAAASUVORK5CYII=", "base64");
  const upload = () => {
    const form = new FormData();
    form.set("image", new Blob([png], { type: "image/png" }), "dress.png");
    return { params: { id: "dress" }, raw: new Request("http://localhost/admin/products/dress/image", { method: "POST", body: form }) };
  };
  const fetch = t.mock.method(globalThis, "fetch", async () => Response.json({}, { status: 502 }));
  const failed = response();
  await product.uploadProductImage(upload(), failed);
  assert.equal(failed.code, 502);
  assert.deepEqual(operations, []);

  fetch.mock.mockImplementation(async (_url, init) => {
    assert.match(init.body.get("prompt"), /brimless knit beanie/);
    assert.match(init.body.get("prompt"), /Do not add a projecting brim/);
    operations.push("edit");
    return Response.json({ data: [{ b64_json: Buffer.from("cleaned").toString("base64") }] });
  });
  const saved = response();
  await product.uploadProductImage(upload(), saved);
  assert.equal(saved.code, 200);
  assert.match(saved.body.data.image_url, /\.webp$/);
  assert.deepEqual(operations, ["edit", "store", "publish", "delete:old.jpg"]);

  item = { name: "Black Heals", category: { name: "Shoes" } };
  fetch.mock.mockImplementation(async (_url, init) => {
    assert.match(init.body.get("prompt"), /Background-only cleanup/);
    assert.match(init.body.get("prompt"), /stone colors, count, shapes and positions/);
    return Response.json({ data: [{ b64_json: Buffer.from("cleaned").toString("base64") }] });
  });
  const shoes = response();
  await product.uploadProductImage(upload(), shoes);
  assert.equal(shoes.code, 200);
});

test("legacy try-on start rejects guests and unsubscribed accounts without consuming a trial", async () => {
  const guest = response();
  await controller(true).start({ ...request("guest"), userType: CommonConstants.GUEST_USER_TYPE }, guest);
  assert.equal(guest.code, 401);
  const member = response();
  await controller(false).start(request("unsubscribed"), member);
  assert.equal(member.code, 402);
  assert.equal(member.body.code, "subscription_required");
});


test("catalog guest uses the same browser balance for a new guest account", async t => {
  const scan = controller(false);
  scan.meter.guestSubject = () => "guest:browser";
  let balance = 60_000;
  scan.meter.reserve = async (_id, subject) => {
    assert.equal(subject, "guest:browser");
    const remaining = balance;
    balance = 0;
    return { remaining };
  };
  const fetch = t.mock.method(globalThis, "fetch", async (_url, init) => {
    assert.equal(JSON.parse(init.body).queue, false);
    return Response.json({ status: "active", id: "session-guest" }, { status: 201 });
  });
  const req = { ...request("guest-meter"), userType: CommonConstants.GUEST_USER_TYPE };
  const first = response();
  await scan.createMirrorSession(req, first);
  assert.equal(first.code, 201);
  assert.equal(first.body.arfitt_remaining_ms, 60_000);
  const repeat = response();
  await scan.createMirrorSession({ ...req, userId: "another-guest" }, repeat);
  assert.equal(repeat.code, 401);
  assert.equal(fetch.mock.callCount(), 1);
});
