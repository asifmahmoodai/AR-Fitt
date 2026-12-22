import { buildPrismaClient } from "../../db/prismaClient.js";
import { LocalDiskBucket } from "../../storage/LocalDiskBucket.js";
import { InMemoryKV } from "../../kv/InMemoryKV.js";

// Built once for the life of the Node process — this app runs as a normal
// persistent VPS server, not on Workers, so there's no per-isolate/per-request
// reconstruction needed the way there would be on the edge.
const prisma = buildPrismaClient();
const productImagesBucket = new LocalDiskBucket(process.env.PRODUCT_IMAGES_DIR || "product_images");
const adminSessionsKV = new InMemoryKV();

export function createAppContext(env = process.env, settings = {}) {
  const config = {
    OPENAI_API_KEY: env.OPENAI_API_KEY?.trim() || "",
    IKAWN_API_KEY: env.IKAWN_API_KEY?.trim() || "",
    RECOMMENDATION_SERVICE_URL: env.RECOMMENDATION_SERVICE_URL || "http://127.0.0.1:5000/recommend",
    SMTP_HOST: env.SMTP_HOST || "",
    SMTP_PORT: env.SMTP_PORT || "465",
    SMTP_USER: env.SMTP_USER || "",
    SMTP_PASSWORD: env.SMTP_PASSWORD || "",
    LOCAL_RECOVERY_MAIL_DIR: env.NODE_ENV !== "production" && env.ALLOWED_ORIGIN_URL === "http://localhost:3000"
      ? env.LOCAL_RECOVERY_MAIL_DIR || ""
      : "",
    ALLOWED_ORIGIN_URL: env.ALLOWED_ORIGIN_URL || "",
    SERVER_HOST_URL: env.SERVER_HOST_URL || "",
    FORGET_PASSWORD_URL: env.FORGET_PASSWORD_URL || "",
    RECOVERY_EMAIL_SENDER: env.RECOVERY_EMAIL_SENDER?.trim() || "",
    FORGET_PASSWORD_EMAIL_SENDER: env.FORGET_PASSWORD_EMAIL_SENDER || "",
    EMAIL_SERVICE_API_KEY_VALUE: env.EMAIL_SERVICE_API_KEY_VALUE || "",
    PAYMENT_SERVICE_API_KEY: env.PAYMENT_SERVICE_API_KEY || "",
    PAYMENT_SERVICE_SUCCESS_URL: env.PAYMENT_SERVICE_SUCCESS_URL || "",
    PAYMENT_SERVICE_CANCEL_URL: env.PAYMENT_SERVICE_CANCEL_URL || "",
    PAYMENT_SERVICE_WEBHOOK_API_KEY: env.PAYMENT_SERVICE_WEBHOOK_API_KEY || "",
    PAYMENT_SERVICE_CHECKOUT_LOGO_FILE: env.PAYMENT_SERVICE_CHECKOUT_LOGO_FILE?.trim(),
    PAYMENT_SERVICE_CHECKOUT_ICON_FILE: env.PAYMENT_SERVICE_CHECKOUT_ICON_FILE?.trim(),
    SIGN_ACCESS_TOKEN_PRIVATE_KEY: env.SIGN_ACCESS_TOKEN_PRIVATE_KEY || "",
    SIGN_REFRESH_TOKEN_PRIVATE_KEY: env.SIGN_REFRESH_TOKEN_PRIVATE_KEY || "",
  };

  const { OPENAI_API_KEY, IKAWN_API_KEY, IKAWN_DASHBOARD_URL, IOS_APP_RELEASE_URL, IOS_APP_RELEASE_VERSION, ...recoverySettings } = settings;
  const recoveryConfig = { ...config, ...recoverySettings };
  config.OPENAI_API_KEY = OPENAI_API_KEY ?? config.OPENAI_API_KEY;
  config.IKAWN_API_KEY = IKAWN_API_KEY ?? config.IKAWN_API_KEY;
  config.IKAWN_DASHBOARD_URL = IKAWN_DASHBOARD_URL;
  config.IOS_APP_RELEASE_URL = IOS_APP_RELEASE_URL;
  config.IOS_APP_RELEASE_VERSION = IOS_APP_RELEASE_VERSION;

  return { config, recoveryConfig, prisma, productImagesBucket, adminSessionsKV };
}
