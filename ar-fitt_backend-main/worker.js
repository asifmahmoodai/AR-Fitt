import { AppReleaseController } from "./adapters/express/controllers/AppReleaseController.js";
import { buildAppReleaseController } from "./frameworks/app_release/index.js";
import { Hono } from "hono";
import { cors } from "hono/cors";
import { bodyLimit } from "hono/body-limit";
import { mountExpressController } from "./adapters/hono/expressCompat.js";
import { AdminAuthMiddleware } from "./middleware/admin_auth/AdminAuthMiddleware.js";
import { integrationSettings, integrationStatus, iosRelease } from "./infra/config/environment/IntegrationSettings.js";
import { createAppContext } from "./infra/config/environment/AppContext.js";
import { CommonConstants } from "./infra/utils/common/Constants.js";

import { InventoryCategoryController } from "./adapters/express/controllers/InventoryCategoryController.js";
import { buildInventoryCategoryController } from "./frameworks/inventory_category/index.js";
import { InventoryItemController } from "./adapters/express/controllers/InventoryItemController.js";
import { buildInventoryItemController } from "./frameworks/inventory_item/index.js";

import { UserController } from "./adapters/express/controllers/UserController.js";
import { buildUserController } from "./frameworks/user/index.js";
import { AuthorizationServiceController } from "./adapters/express/controllers/AuthorizationServiceController.js";
import { buildAuthorizationServiceController } from "./frameworks/authorization_service/index.js";
import { GuestUserController } from "./adapters/express/controllers/GuestUserController.js";
import { buildGuestUserController } from "./frameworks/guest_user/index.js";

import { UserBodyMatrixController } from "./adapters/express/controllers/UserBodyMatrixController.js";
import { buildUserBodyMatrixController } from "./frameworks/user_body_matrix/index.js";
import { UserFaceMatrixController } from "./adapters/express/controllers/UserFaceMatrixController.js";
import { buildUserFaceMatrixController } from "./frameworks/user_face_matrix/index.js";
import { UserBodyImageController } from "./adapters/express/controllers/UserBodyImageController.js";
import { buildUserBodyImageController } from "./frameworks/user_body_image/index.js";
import { UserFaceImageController } from "./adapters/express/controllers/UserFaceImageController.js";
import { buildUserFaceImageController } from "./frameworks/user_face_image/index.js";

import { PaymentController } from "./adapters/express/controllers/PaymentController.js";
import { buildPaymentController } from "./frameworks/payment/index.js";
import { SubscriptionPlanController } from "./adapters/express/controllers/SubscriptionPlanController.js";
import { buildSubscriptionPlanController } from "./frameworks/subscription_plan/index.js";

import { AdminAuthController } from "./adapters/express/controllers/AdminAuthController.js";
import { buildAdminAuthController } from "./frameworks/admin_auth/index.js";
import { AdminUserController } from "./adapters/express/controllers/AdminUserController.js";
import { buildAdminUserController } from "./frameworks/admin_user/index.js";
import { AdminCategoryController } from "./adapters/express/controllers/AdminCategoryController.js";
import { buildAdminCategoryController } from "./frameworks/admin_category/index.js";
import { AdminProductController } from "./adapters/express/controllers/AdminProductController.js";
import { buildAdminProductController } from "./frameworks/admin_product/index.js";

import { StorePortalController } from "./adapters/express/controllers/StorePortalController.js";
import { OrderController } from "./adapters/express/controllers/OrderController.js";
import { PasswordRecoveryController } from "./adapters/express/controllers/PasswordRecoveryController.js";
import { RecommendationController } from "./adapters/express/controllers/RecommendationController.js";
import { TryOnController } from "./adapters/express/controllers/TryOnController.js";

const app = new Hono();

app.use("*", async (c, next) => {
  return cors({
    origin: process.env.ALLOWED_ORIGIN_URL || "http://localhost:3000",
    allowMethods: ["GET", "POST", "PUT", "DELETE", "OPTIONS"],
    allowHeaders: [
      "Content-Type",
      "Idempotency-Key",
      "Authorization",
      "X-Requested-With",
      "Accept",
      "Origin",
      "x-admin-auth-token",
      "admin-authorization",
      "x-admin-refresh-token",
    ],
    exposeHeaders: [CommonConstants.ACCESS_TOKEN, CommonConstants.REFRESH_TOKEN],
    credentials: true,
  })(c, next);
});

app.use("*", async (c, next) => {
  const settings = await integrationSettings.read().catch(() => null);
  c.set("appContext", createAppContext(process.env, settings ?? {}));
  await next();
});

InventoryCategoryController.registerRoutes(app, buildInventoryCategoryController);
InventoryItemController.registerRoutes(app, buildInventoryItemController);

PasswordRecoveryController.registerRoutes(app);
OrderController.registerRoutes(app);
StorePortalController.registerRoutes(app);
RecommendationController.registerRoutes(app);
TryOnController.registerRoutes(app);
UserController.registerRoutes(app, buildUserController);
AuthorizationServiceController.registerRoutes(app, buildAuthorizationServiceController);
GuestUserController.registerRoutes(app, buildGuestUserController);

UserBodyMatrixController.registerRoutes(app, buildUserBodyMatrixController);
UserFaceMatrixController.registerRoutes(app, buildUserFaceMatrixController);
UserBodyImageController.registerRoutes(app, buildUserBodyImageController);
UserFaceImageController.registerRoutes(app, buildUserFaceImageController);

PaymentController.registerRoutes(app, buildPaymentController);
SubscriptionPlanController.registerRoutes(app, buildSubscriptionPlanController);

app.get("/ios-app-release", c => {
  c.header("Cache-Control", "no-store");
  const { IOS_APP_RELEASE_URL, IOS_APP_RELEASE_VERSION } = c.get("appContext").config;
  return c.json({ data: iosRelease(IOS_APP_RELEASE_URL, IOS_APP_RELEASE_VERSION) });
});

const integrationsPath = "/admin/integrations";
app.use(integrationsPath, bodyLimit({ maxSize: 12 * 1024 }));
const integrations = mountExpressController(app, context => new AdminAuthMiddleware(
  context.config, context.adminSessionsKV, context.prisma
));
const verifyAdmin = (auth, req, res, next) => auth.verifyAdminToken(req, res, next);
const manageIntegrations = update => async (_auth, req, res) => {
  res.set("Cache-Control", "no-store");
  try {
    const settings = await (update ? integrationSettings.update(req.body) : integrationSettings.read());
    const { config, recoveryConfig } = createAppContext(process.env, settings);
    return res.json({ data: integrationStatus(config, recoveryConfig) });
  } catch (error) {
    const invalid = error.status === 400;
    return res.status(invalid ? 400 : 503).json({
      message: invalid ? error.message : "Integration settings could not be read or saved.",
    });
  }
};
integrations.get(integrationsPath, verifyAdmin, manageIntegrations(false));
integrations.put(integrationsPath, verifyAdmin, manageIntegrations(true));

AdminAuthController.registerRoutes(app, buildAdminAuthController);
AdminUserController.registerRoutes(app, buildAdminUserController);
AdminCategoryController.registerRoutes(app, buildAdminCategoryController);
AdminProductController.registerRoutes(app, buildAdminProductController);
AppReleaseController.registerRoutes(app, buildAppReleaseController);

export default app;
