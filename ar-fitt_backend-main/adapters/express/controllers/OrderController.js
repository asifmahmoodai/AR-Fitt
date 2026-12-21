import { randomUUID } from 'node:crypto';
import { SignJWT, jwtVerify } from 'jose';
import { mountExpressController } from '../../hono/expressCompat.js';
import { AdminAuthMiddleware } from '../../../middleware/admin_auth/AdminAuthMiddleware.js';
import { CommonConstants } from '../../../infra/utils/common/Constants.js';

export const transitions = {
  pending: ['confirmed', 'cancelled'], confirmed: ['processing', 'cancelled'],
  processing: ['shipped', 'cancelled'], shipped: ['out_for_delivery', 'delivered'],
  out_for_delivery: ['delivered'], delivered: [], cancelled: [],
};
const include = { events: { orderBy: { created_at: 'asc' } } };
const fail = (status, message) => Object.assign(new Error(message), { status });
const text = (value, max, required = false) => {
  if (typeof value !== 'string' || value.trim().length > max || (required && !value.trim())) throw fail(400, 'Please provide valid order details.');
  return value.trim();
};

export class OrderController {
  constructor(context) {
    this.prisma = context.prisma;
    this.config = context.config;
    this.adminAuth = new AdminAuthMiddleware(context.config, context.adminSessionsKV, context.prisma);
  }
  async customer(req, res, next, allowGuest = false) {
    if (!req.headers.authorization && allowGuest) {
      req.userId = randomUUID();
      req.newGuestSession = true;
      return next();
    }
    let payload;
    const guestAudience = `${this.config.ALLOWED_ORIGIN_URL}/guest-orders`;
    try {
      ({ payload } = await jwtVerify(req.headers.authorization?.replace(/^Bearer /, '') || '', new TextEncoder().encode(this.config.SIGN_ACCESS_TOKEN_PRIVATE_KEY), {
        issuer: this.config.SERVER_HOST_URL,
        audience: [this.config.ALLOWED_ORIGIN_URL, guestAudience],
        algorithms: [CommonConstants.JWT_TOKEN_ALGORITHM],
      }));
      if (!payload.sub) throw new Error('Invalid session');
      if (payload.userType === 'guest_checkout' && payload.aud === guestAudience) {
        req.userId = payload.sub;
        return next();
      }
      if (payload.aud !== this.config.ALLOWED_ORIGIN_URL || !CommonConstants.ALL_USERS_ACCESS.includes(payload.userType)) throw new Error('Invalid session');
    } catch { return res.status(401).json({ message: 'Your order session has expired. Please sign in or return to checkout to place a new guest order.' }); }
    const user = await this.prisma.user.findUnique({ where: { id: payload.sub } });
    if (!user) return res.status(401).json({ message: 'Please sign in to view your orders.' });
    req.userId = user.id;
    return next();
  }
  async create(req, res) {
    const body = req.body || {};
    const customer_name = text(body.name, 160, true);
    const customer_email = text(body.email, 254, true);
    const address = text(body.address, 1000, true);
    const phone = text(body.phone, 30, true);
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(customer_email) || !/^\+?\d{7,15}$/.test(phone)) throw fail(400, 'Enter a valid email and phone number.');
    if (!Array.isArray(body.items) || !body.items.length || body.items.length > 100) throw fail(400, 'Your cart must contain between 1 and 100 products.');
    const quantities = new Map();
    for (const item of body.items) {
      if (!item || typeof item !== "object") throw fail(400, "Invalid product in cart.");
      const id = text(item.id, 100, true);
      if (!Number.isInteger(item.quantity) || item.quantity < 1 || item.quantity > 99) throw fail(400, 'Product quantities must be between 1 and 99.');
      quantities.set(id, (quantities.get(id) || 0) + item.quantity);
      if (quantities.get(id) > 99) throw fail(400, 'Product quantities must be between 1 and 99.');
    }
    const products = await this.prisma.inventory_item.findMany({ where: { id: { in: [...quantities.keys()] } } });
    if (products.length !== quantities.size) throw fail(400, 'A product is no longer available. Please update your cart.');
    const items = products.map(p => {
      const amount = Number(p.price);
      if (!Number.isFinite(amount) || amount < 0 || amount > 100000 || !['GBP', '£'].includes(p.currency.trim().toUpperCase())) throw fail(400, 'A product has an unsupported price or currency. Please contact support.');
      return { id: p.id, name: p.name, price: Math.round(amount * 100) / 100, quantity: quantities.get(p.id) };
    });
    const total_minor = items.reduce((sum, i) => sum + Math.round(i.price * 100) * i.quantity, 0);
    if (!Number.isSafeInteger(total_minor) || total_minor > 2147483647) throw fail(400, 'Order total is too large.');
    // This token grants access only to this guest's orders, not to account or
    // admin APIs. No account, password, or made-up profile details are needed.
    const guestToken = req.newGuestSession ? await new SignJWT({ userType: 'guest_checkout' })
      .setProtectedHeader({ alg: CommonConstants.JWT_TOKEN_ALGORITHM, typ: 'JWT' })
      .setIssuer(this.config.SERVER_HOST_URL)
      .setAudience(`${this.config.ALLOWED_ORIGIN_URL}/guest-orders`)
      .setSubject(req.userId)
      .setIssuedAt()
      .setExpirationTime('30d')
      .sign(new TextEncoder().encode(this.config.SIGN_ACCESS_TOKEN_PRIVATE_KEY)) : undefined;
    const id = randomUUID();
    const createOrder = this.prisma.shop_order.create({ data: {
      id, user_id: req.userId, customer_name, customer_email, address, phone, items, total_minor,
      events: { create: { id: randomUUID(), status: 'pending', note: 'Order placed. Awaiting confirmation.' } },
    }, include });
    const storeIds = [...new Set(products.map(product => product.store_id).filter(Boolean))].sort();
    const email = customer_email.toLowerCase();
    const customer = { name: customer_name, phone, last_order_at: new Date() };
    // Write the shopper's store relationships with the order, using the
    // inventory owners resolved by checkout rather than values from the cart.
    const [order] = await this.prisma.$transaction([
      createOrder,
      ...storeIds.map(store_id => this.prisma.store_customer.upsert({
        where: { store_id_email: { store_id, email } },
        create: { store_id, email, ...customer },
        update: customer,
      })),
    ]);
    return res.status(201).json({ data: order, ...(guestToken ? { guestToken } : {}) });
  }
  async list(req, res, admin = false) {
    const page = Math.max(1, Math.min(100000, parseInt(req.query.page, 10) || 1));
    const where = admin ? {} : { user_id: req.userId };
    if (req.query.status) {
      if (!Object.hasOwn(transitions, req.query.status)) throw fail(400, 'Invalid order status.');
      where.status = req.query.status;
    }
    if (admin && req.query.search) {
      const search = String(req.query.search).slice(0, 160);
      where.OR = ['id', 'customer_name', 'customer_email', 'tracking_number'].map(key => ({ [key]: { contains: search, mode: 'insensitive' } }));
    }
    const [orders, total] = await Promise.all([
      this.prisma.shop_order.findMany({ where, orderBy: [{ created_at: 'desc' }, { id: 'desc' }], skip: (page - 1) * 20, take: 20 }),
      this.prisma.shop_order.count({ where }),
    ]);
    return res.json({ data: orders, total, page, pageSize: 20 });
  }
  async detail(req, res, admin = false) {
    const order = await this.prisma.shop_order.findFirst({ where: { id: req.params.id, ...(admin ? {} : { user_id: req.userId }) }, include });
    if (!order) throw fail(404, 'Order not found.');
    return res.json({ data: order });
  }
  async update(req, res) {
    const body = req.body || {};
    if (!Object.hasOwn(transitions, body.status) || !Number.isInteger(body.version)) throw fail(400, 'Invalid status or order version.');
    const carrier = text(body.carrier ?? '', 120);
    const tracking_number = text(body.tracking_number ?? '', 160);
    const note = text(body.note ?? '', 1000);
    if (Boolean(carrier) !== Boolean(tracking_number)) throw fail(400, 'Provide both carrier and tracking number.');
    let estimated_delivery = null;
    if (body.estimated_delivery) {
      if (!/^\d{4}-\d{2}-\d{2}$/.test(body.estimated_delivery)) throw fail(400, 'Invalid estimated delivery date.');
      estimated_delivery = new Date(`${body.estimated_delivery}T00:00:00Z`);
      if (!Number.isFinite(+estimated_delivery) || estimated_delivery.toISOString().slice(0, 10) !== body.estimated_delivery) throw fail(400, 'Invalid estimated delivery date.');
    }
    const order = await this.prisma.$transaction(async tx => {
      const current = await tx.shop_order.findUnique({ where: { id: req.params.id } });
      if (!current) throw fail(404, 'Order not found.');
      if (current.status !== body.status && !transitions[current.status].includes(body.status)) throw fail(400, 'This status change is not allowed.');
      const updated = await tx.shop_order.updateMany({ where: { id: current.id, version: body.version }, data: {
        status: body.status, carrier, tracking_number, estimated_delivery, version: { increment: 1 },
      } });
      if (updated.count !== 1) throw fail(409, 'This order was updated by another administrator. Refresh and try again.');
      await tx.shop_order_event.create({ data: { id: randomUUID(), order_id: current.id, status: body.status, note: note || (current.status === body.status ? 'Tracking details updated.' : 'Order status updated.') } });
      return tx.shop_order.findUnique({ where: { id: current.id }, include });
    });
    return res.json({ data: order });
  }
  static registerRoutes(app, build = c => new OrderController(c)) {
    const router = mountExpressController(app, build);
    const customer = (c, req, res, next) => c.customer(req, res, next);
    const admin = (c, req, res, next) => c.adminAuth.verifyAdminToken(req, res, next);
    const handle = fn => async (c, req, res) => { res.set('Cache-Control', 'no-store'); try { return await fn(c, req, res); } catch (e) {
      if (!e.status) console.error('Order request failed:', e.code || e.name);
      return res.status(e.status || 500).json({ message: e.status ? e.message : 'Unable to process order. Please try again.' });
    } };
    router.post('/orders', (c,q,s,next) => c.customer(q,s,next,true), handle((c,q,s) => c.create(q,s)));
    router.get('/orders', customer, handle((c,q,s) => c.list(q,s)));
    router.get('/orders/:id', customer, handle((c,q,s) => c.detail(q,s)));
    router.get('/admin/orders', admin, handle((c,q,s) => c.list(q,s,true)));
    router.get('/admin/orders/:id', admin, handle((c,q,s) => c.detail(q,s,true)));
    router.put('/admin/orders/:id', admin, handle((c,q,s) => c.update(q,s)));
  }
}
