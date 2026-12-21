import test from "node:test";
import assert from "node:assert/strict";
import { CreateSubscriptionUseCase } from "../usecases/payment/CreateSubscription.js";
import { PaymentController } from "../adapters/express/controllers/PaymentController.js";
import { PaymentServiceAdapter } from "../adapters/payment_service/PaymentServiceAdapter.js";
import { SubscriptionValidation } from "../middleware/data_validation/SubscriptionValidation.js";
import { Headers } from "../middleware/common/headers.js";
import { Hono } from "hono";

function buildUseCase({ subscription = null, customer = null, subscribed = false, checkoutResult = ["https://checkout.stripe.com/test", null] } = {}) {
  const calls = [];
  const user = {
    getID: () => "user-1",
    getEmail: () => "member@example.com",
    getIsSubscribed: () => subscribed,
  };
  const useCase = new CreateSubscriptionUseCase(
    { getUserByEmail: async () => [user, null] },
    {
      createCheckoutSession: async (...args) => {
        calls.push(args);
        return checkoutResult;
      },
    },
    { getUserSubscriptionByUserID: async () => [subscription, null] },
    {
      getPaymentServiceUserByUserID: async () => [
        customer ? { getPaymentServiceUserID: () => customer } : null,
        null,
      ],
    }
  );
  return { useCase, calls };
}

test("new user starts checkout with email", async () => {
  const { useCase, calls } = buildUseCase();
  const response = await useCase.execute("member@example.com", "price_123");
  assert.equal(response.getStatusCode(), 201);
  assert.deepEqual(calls, [["user-1", "price_123", { customer_email: "member@example.com" }]]);
  assert.equal(response.getResponseMessage().message.checkout_session_url, "https://checkout.stripe.com/test");
});

test("renewal reuses the saved Stripe customer even if the status flag is stale", async () => {
  const { useCase, calls } = buildUseCase({ customer: "cus_123", subscribed: true });
  const response = await useCase.execute("member@example.com", "price_123");
  assert.equal(response.getStatusCode(), 201);
  assert.deepEqual(calls, [["user-1", "price_123", { customer: "cus_123" }]]);
});

test("existing subscription does not create a second checkout session", async () => {
  const { useCase, calls } = buildUseCase({ subscription: {}, customer: "cus_123", subscribed: true });
  const response = await useCase.execute("member@example.com", "price_123");
  assert.equal(response.getStatusCode(), 409);
  assert.equal(response.getResponseMessage().messageCode, "subscription_already_exists");
  assert.equal(calls.length, 0);
});

test("obsolete price IDs return a useful client error", async () => {
  const stripeError = {
    type: "StripeInvalidRequestError",
    code: "resource_missing",
    param: "line_items[0][price]",
  };
  const { useCase } = buildUseCase({ checkoutResult: [null, stripeError] });
  const response = await useCase.execute("member@example.com", "price_placeholder_monthly");
  assert.equal(response.getStatusCode(), 400);
  assert.equal(response.getResponseMessage().messageCode, "invalid_subscription_price");
});

test("missing Stripe configuration stops checkout before contacting Stripe", async () => {
  const adapter = new PaymentServiceAdapter({ PAYMENT_SERVICE_API_KEY: "" });
  adapter.stripe.checkout.sessions.create = () => {
    assert.fail("Checkout contacted Stripe without billing credentials");
  };
  const checkoutResult = await adapter.createCheckoutSession("user-1", "price_123", {});
  const { useCase } = buildUseCase({ checkoutResult });
  const response = await useCase.execute("member@example.com", "price_123");
  assert.equal(response.getStatusCode(), 503);
  assert.equal(response.getResponseMessage().messageCode, "payment_checkout_unavailable");
});

test("POST route rejects invalid checkout input before querying the user", async () => {
  const app = new Hono();
  app.use("*", async (c, next) => {
    c.set("appContext", {});
    await next();
  });
  PaymentController.registerRoutes(app, () => ({
    commonHeaders: new Headers(),
    subscriptionValidation: new SubscriptionValidation(),
    createSubscription: () => { throw new Error("Invalid request reached checkout"); },
  }));

  const response = await app.request("/payment/createSubscription", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: "{}",
  });
  assert.equal(response.status, 400);
  assert.equal((await response.json()).messageCode, "invalid_data_in_request");
});


test("hosted checkout applies ARFitt branding and returns to subscription plans", async () => {
  const adapter = new PaymentServiceAdapter({
    PAYMENT_SERVICE_API_KEY: "sk_test_stub",
    PAYMENT_SERVICE_SUCCESS_URL: "https://arfitt.example/signup?session_id={CHECKOUT_SESSION_ID}",
    PAYMENT_SERVICE_CANCEL_URL: "https://arfitt.example/signup",
    PAYMENT_SERVICE_CHECKOUT_LOGO_FILE: "file_logo123",
    PAYMENT_SERVICE_CHECKOUT_ICON_FILE: "file_icon123",
  });
  adapter.stripe.checkout.sessions.create = async (params, options) => {
    assert.equal(params.line_items[0].price, "price_monthly");
    assert.equal(params.branding_settings.display_name, "ARFitt");
    assert.equal(params.branding_settings.font_family, "inter");
    assert.deepEqual(params.branding_settings.logo, { type: "file", file: "file_logo123" });
    assert.deepEqual(params.branding_settings.icon, { type: "file", file: "file_icon123" });
    assert.equal(params.branding_settings.button_color, "#286860");
    assert.equal(params.cancel_url, "https://arfitt.example/signup?plans=1");
    assert.equal(options.apiVersion, "2025-09-30.clover");
    return { url: "https://checkout.stripe.com/test" };
  };
  assert.deepEqual(await adapter.createCheckoutSession("user-1", "price_monthly", {}), ["https://checkout.stripe.com/test", null]);
});
