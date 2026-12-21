import { createHash, randomBytes } from "node:crypto";
import Joi from "joi";
import { mountExpressController } from "../../hono/expressCompat.js";
import { buildAdminProductController } from "../../../frameworks/admin_product/index.js";
import { verifyPassword } from "../../../middleware/crypto/passwordHashing.js";

const SESSION_DURATION_MS = 8 * 60 * 60 * 1000;
const PAGE_SIZE = 25;
const storeFields = { id: true, name: true, website: true, login_version: true };
const tokenHash = token => createHash("sha256").update(token).digest("hex");
const invalidLogin = "The store email or password is incorrect.";
const emptyPasswordHash = `pbkdf2-sha512$210000$${"0".repeat(32)}$${"0".repeat(128)}`;
const loginSchema = Joi.object({
  email: Joi.string().trim().lowercase().email({ tlds: { allow: false } }).max(254).required(),
  password: Joi.string().max(128).required(),
});
const pageSchema = Joi.number().integer().min(1).max(100000).default(1);
const quantitySchema = Joi.object({ quantity: Joi.number().strict().integer().min(0).max(2147483647).required() });

export class StorePortalController {
  constructor(context) {
    this.prisma = context.prisma;
    this.inventory = buildAdminProductController(context);
  }

  async login(req, res) {
    const { error, value } = loginSchema.validate(req.body);
    if (error) return res.status(400).json({ message: "Enter a valid store email and password." });

    const store = await this.prisma.store.findUnique({
      where: { login_email: value.email },
      select: { ...storeFields, login_password_hash: true },
    });
    const validPassword = await verifyPassword(value.password, store?.login_password_hash ?? emptyPasswordHash);
    if (!store?.login_version || !validPassword) return res.status(401).json({ message: invalidLogin });

    const token = randomBytes(32).toString("hex");
    await this.prisma.$transaction([
      this.prisma.store_session.deleteMany({
        where: { store_id: store.id, expires_at: { lte: new Date() } },
      }),
      this.prisma.store_session.create({
        data: {
          token_hash: tokenHash(token),
          store_id: store.id,
          login_version: store.login_version,
          expires_at: new Date(Date.now() + SESSION_DURATION_MS),
        },
      }),
    ]);
    return res.json({ data: { token } });
  }

  async authenticate(req, res, next) {
    res.set("Cache-Control", "no-store");
    const token = /^Bearer ([a-f0-9]{64})$/.exec(req.headers.authorization ?? "")?.[1];
    if (!token) return res.status(401).json({ message: "Sign in to your store." });

    const session = await this.prisma.store_session.findUnique({
      where: { token_hash: tokenHash(token) },
      include: { store: { select: storeFields } },
    });
    if (!session || session.expires_at <= new Date() || session.login_version !== session.store.login_version) {
      return res.status(401).json({ message: "Your store session has ended. Sign in again." });
    }
    req.storeSession = session;
    return next();
  }

  async logout(req, res) {
    await this.prisma.store_session.deleteMany({ where: { token_hash: req.storeSession.token_hash } });
    return res.status(204).end();
  }

  profile(req, res) {
    const { id, name, website } = req.storeSession.store;
    return res.json({ data: { id, name, website } });
  }

  async list(req, res, model, select, orderBy) {
    const { error, value: page } = pageSchema.validate(req.query.page);
    if (error) return res.status(400).json({ message: "Enter a valid page number." });

    const where = { store_id: req.storeSession.store_id };
    const [data, total] = await Promise.all([
      model.findMany({ where, select, orderBy, skip: (page - 1) * PAGE_SIZE, take: PAGE_SIZE }),
      model.count({ where }),
    ]);
    return res.json({ data, total, pageSize: PAGE_SIZE });
  }

  async updateStock(req, res) {
    const { error, value } = quantitySchema.validate(req.body);
    if (error) return res.status(400).json({ message: "Enter a whole stock quantity between 0 and 2,147,483,647." });
    const updated = await this.prisma.inventory_item.updateMany({
      where: { id: req.params.id, store_id: req.storeSession.store_id },
      data: { quantity: value.quantity },
    });
    if (!updated.count) return res.status(404).json({ message: "Product not found in your inventory." });
    return res.status(204).end();
  }

  static registerRoutes(app) {
    const router = mountExpressController(app, context => new StorePortalController(context));
    const auth = (c, req, res, next) => c.authenticate(req, res, next);
    router.post("/store-portal/login", (c, req, res) => {
      res.set("Cache-Control", "no-store");
      return c.login(req, res);
    });
    router.post("/store-portal/logout", auth, (c, req, res) => c.logout(req, res));
    router.get("/store-portal/profile", auth, (c, req, res) => c.profile(req, res));
    router.get("/store-portal/inventory", auth, (c, req, res) => c.list(
      req, res, c.prisma.inventory_item,
      { id: true, sku: true, name: true, brand: true, price: true, currency: true, quantity: true },
      { id: "asc" },
    ));
    router.put("/store-portal/inventory/:id/stock", auth, (c, req, res) => c.updateStock(req, res));
    router.post("/store-portal/inventory/import", auth, (c, req, res) =>
      c.inventory.importInventory(req, res, req.storeSession.store_id));
    router.get("/store-portal/customers", auth, (c, req, res) => c.list(
      req, res, c.prisma.store_customer,
      { name: true, email: true, phone: true, last_order_at: true },
      [{ last_order_at: "desc" }, { email: "asc" }],
    ));
  }
}
