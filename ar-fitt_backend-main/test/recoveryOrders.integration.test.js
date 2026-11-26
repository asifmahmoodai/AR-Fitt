// Isolated PostgreSQL integration tests. Creates and drops a temporary database;
// no application data or real emails are used.
import 'dotenv/config';
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import pg from 'pg';
import { Hono } from 'hono';
import { PrismaPg } from '@prisma/adapter-pg';
import { PrismaClient } from '../infra/db/generated/prisma/index.js';
import { UserBodyImageController } from '../adapters/express/controllers/UserBodyImageController.js';
import { buildUserBodyImageController } from '../frameworks/user_body_image/index.js';
import { OrderController } from '../adapters/express/controllers/OrderController.js';
import { PasswordRecoveryController } from '../adapters/express/controllers/PasswordRecoveryController.js';
import { AuthService } from '../middleware/authorization_service/usecases/AuthService.js';
import { AdminAuthService } from '../middleware/admin_auth/AdminAuthService.js';
import { InMemoryKV } from '../infra/kv/InMemoryKV.js';
import { GuestUserController } from '../adapters/express/controllers/GuestUserController.js';
import { buildGuestUserController } from '../frameworks/guest_user/index.js';
import { InventoryItemController } from '../adapters/express/controllers/InventoryItemController.js';
import { buildInventoryItemController } from '../frameworks/inventory_item/index.js';
import { RecommendationController } from '../adapters/express/controllers/RecommendationController.js';
import { hashPassword, verifyPassword } from '../middleware/crypto/passwordHashing.js';
const config = { SIGN_ACCESS_TOKEN_PRIVATE_KEY: 'isolated-integration-test-secret', SIGN_REFRESH_TOKEN_PRIVATE_KEY: 'isolated-refresh-secret', SERVER_HOST_URL: 'http://test-api', ALLOWED_ORIGIN_URL: 'http://test-app', FORGET_PASSWORD_URL: 'http://test-app/reset-password?token=%s', FORGET_PASSWORD_EMAIL_SENDER: 'test@example.com', EMAIL_SERVICE_API_KEY_VALUE: 'mocked' };

test('password recovery and order lifecycle against isolated PostgreSQL', async t => {
  const database = `arfitt_test_${Date.now()}`;
  const connection = new URL(process.env.DATABASE_URL);
  const admin = new pg.Client({ connectionString: connection.toString() }); await admin.connect();
  await admin.query(`CREATE DATABASE "${database}"`);
  let prisma;
  t.after(async () => { if (prisma) await prisma.$disconnect(); await admin.query(`DROP DATABASE "${database}" WITH (FORCE)`); await admin.end(); });
  connection.pathname = `/${database}`;
  const sql = new pg.Client({ connectionString: connection.toString() }); await sql.connect();
  for (const migration of ['20260709165030_init', '20261106160000_password_recovery_orders']) await sql.query(await readFile(new URL(`../prisma/migrations/${migration}/migration.sql`, import.meta.url), 'utf8'));
  await sql.end();
  prisma = new PrismaClient({ adapter: new PrismaPg({ connectionString: connection.toString() }) });
  for (const id of ['alice', 'bob', 'admin', 'guest']) await prisma.user.create({ data: { id, email: `${id}@example.com`, gender: 'other', dob: new Date('2000-01-01'), is_verified: true, is_subscribed: true, is_body_scanned: false, is_face_scanned: false, role: id === 'admin' ? 'admin' : 'user', created_at: new Date() } });
  const originalHash = await hashPassword('Original123');
  await prisma.user_credential.create({ data: { user_email: 'alice@example.com', password_hash: originalHash, created_at: new Date() } });
  await prisma.user_credential.create({ data: { user_email: 'bob@example.com', password_hash: originalHash, created_at: new Date() } });
  await prisma.inventory_category.create({ data: { id: 'cat', name: 'Test', type: 'Apparel', created_at: new Date() } });
  await prisma.inventory_item.create({ data: { id: 'product', category_id: 'cat', name: 'Test shirt', brand: 'Test', price: '12.34', currency: 'GBP', lens_id: '' } });
  const context = { prisma, config, adminSessionsKV: new InMemoryKV() };
  const emails = [];
  const mail = { sendEmail: async (to, subject, message) => { emails.push({ to, message }); return null; } };
  const app = new Hono();
  app.use('*', async (c, next) => { c.set('appContext', context); await next(); });
  PasswordRecoveryController.registerRoutes(app, c => new PasswordRecoveryController(c, mail));
  OrderController.registerRoutes(app);
  GuestUserController.registerRoutes(app, buildGuestUserController);
  InventoryItemController.registerRoutes(app, buildInventoryItemController);
  RecommendationController.registerRoutes(app);
  let scanUnavailable = false;
  UserBodyImageController.registerRoutes(app, context => {
    const controller = buildUserBodyImageController(context);
    controller.fetch = async () => scanUnavailable
      ? Response.json({error: 'Unavailable'}, {status: 502})
      : Response.json({recommendations: 'Size = M\nRecommended shirt colors = Blue, Green\nRecommended shirts = product'});
    return controller;
  });
  const auth = new AuthService(config);
  const alice = await auth.generateToken('alice', 'web', 'registered_user_type');
  const bob = await auth.generateToken('bob', 'web', 'registered_user_type');
  const guest = await auth.generateToken('guest', 'web', 'guest_user');
  const adminToken = (await new AdminAuthService(config).generateAdminToken('admin', 'admin@example.com')).accessToken;
  const request = (path, method = 'GET', body, token, isAdmin = false) => app.request(path, { method, headers: { 'Content-Type': 'application/json', ...(token ? { [isAdmin ? 'x-admin-auth-token' : 'Authorization']: `Bearer ${token}` } : {}) }, ...(body ? { body: JSON.stringify(body) } : {}) });
  let order;
  await t.test('personal suggestions use the signed-in subject, shortlist at most four and support guest profiles', async () => {
    await prisma.inventory_item.createMany({ data: Array.from({length: 8}, (_, i) => ({ id: `pick-${i}`, category_id: 'cat', name: `${i < 3 ? 'Blue' : 'Green'} Shirt ${i}`, brand: 'Test', price: '10.00', currency: 'GBP', lens_id: '', gender: i === 7 ? 'female' : null })) });
    await prisma.inventory_item_size.createMany({ data: Array.from({length: 8}, (_, i) => ({ id: `pick-size-${i}`, item_id: `pick-${i}`, size: i === 0 ? 'Large' : 'Medium' })) });
    await prisma.user.update({ where: {id:'guest'}, data: {gender:'male'} });
    await prisma.user_body_image.create({ data: { user_id:'guest', body_image:'test-only', recommended_size:'M', recommended_colors:'Green, Blue', recommended_shirts:'pick-0, pick-5, pick-4' } });
    assert.equal((await request('/recommendations?categoryID=cat')).status,401);
    const response=await request('/recommendations?categoryID=cat&userid=alice','GET',null,guest);
    assert.equal(response.status,200); assert.equal(response.headers.get('cache-control'),'no-store');
    const body=await response.json(); assert.equal(body.data.length,4); assert.equal(body.data[0].id,'pick-5');
    assert.ok(body.data.every(p=>!['pick-0','pick-7'].includes(p.id))); assert.equal(body.profile.size,'M');
    assert.ok(body.data[0].matchReasons.includes('Available in M')); assert.equal(body.data[0].body_image,undefined);
    const noProfile=await (await request('/recommendations?categoryID=cat&userid=guest','GET',null,bob)).json();
    assert.equal(noProfile.hasProfile,false); assert.equal(noProfile.data.length,0);
    const catalogue=await request('/category/inventoryItems?categoryID=cat&userid=guest','GET',null,guest);
    assert.equal(catalogue.status,200); assert.ok((await catalogue.json()).message.length>4);
  });
  await t.test('shared product details are public while account and catalogue session routes remain protected', async () => {
    await prisma.inventory_item_image_url.create({ data: { id: 'image-url', item_id: 'product', image_url: '/product_images/test-shirt.png' } });
    await prisma.inventory_item_size.create({ data: { id: 'product-size', item_id: 'product', size: 'M' } });
    const response = await request('/products/product');
    assert.equal(response.status, 200);
    assert.equal(response.headers.get('access-control-allow-origin'), '*');
    const product = (await response.json()).data;
    assert.equal(product.name, 'Test shirt');
    assert.equal(product.price, '12.34');
    assert.equal(product.itemImagesURLs[0].imageURL, '/product_images/test-shirt.png');
    assert.equal(product.itemSizes[0].size, 'M');
    assert.equal(product.email, undefined);
    assert.equal(product.user_id, undefined);
    assert.equal((await request('/products/product', 'GET', null, 'expired-token')).status, 200);
    assert.equal((await request('/products/missing-product')).status, 404);
    assert.equal((await request('/products/bad%20id')).status, 400);
    assert.equal((await request('/products/product', 'PUT', { price: '0' })).status, 404);
    assert.equal((await request('/category/inventoryItems?categoryID=cat')).status, 401);
  });
  await t.test('guest checkout needs no account and keeps orders private with an order-only session', async () => {
    const body = { name: 'Guest Customer', email: 'guest-buyer@example.com', address: 'Guest delivery address', phone: '+441234567890', items: [{ id: 'product', quantity: 2, price: 0 }], user_id: 'alice', total: 0 };
    assert.equal((await request('/orders')).status, 401);
    assert.equal((await request('/orders', 'POST', { ...body, items: [] })).status, 400);
    assert.equal((await request('/orders', 'POST', body, 'invalid-token')).status, 401);
    const usersBefore = await prisma.user.count();
    const response = await request('/orders', 'POST', body);
    assert.equal(response.status, 201);
    assert.equal(response.headers.get('cache-control'), 'no-store');
    const { data: guestOrder, guestToken } = await response.json();
    assert.ok(guestToken);
    assert.equal(guestOrder.total_minor, 2468);
    assert.notEqual(guestOrder.user_id, 'alice');
    assert.equal(await prisma.user.count(), usersBefore);
    assert.equal((await request(`/orders/${guestOrder.id}`)).status, 401);
    assert.equal((await request(`/orders/${guestOrder.id}`, 'GET', null, alice)).status, 404);
    const detail = await request(`/orders/${guestOrder.id}`, 'GET', null, guestToken);
    assert.equal(detail.status, 200);
    assert.equal((await detail.json()).data.events[0].status, 'pending');
    const second = await request('/orders', 'POST', body, guestToken);
    assert.equal(second.status, 201);
    const secondBody = await second.json();
    assert.equal(secondBody.data.user_id, guestOrder.user_id);
    assert.equal(secondBody.guestToken, undefined);
    assert.equal((await (await request('/orders', 'GET', null, guestToken)).json()).total, 2);
    const otherGuest = await (await request('/orders', 'POST', body)).json();
    assert.equal((await request(`/orders/${guestOrder.id}`, 'GET', null, otherGuest.guestToken)).status, 404);
    assert.equal((await request('/admin/orders', 'GET', null, guestToken, true)).status, 401);
    // The checkout token cannot authenticate against the site's account APIs.
    assert.equal((await auth.verifyAccessToken(guestToken, ['guest_user', 'registered_user_type']))[0], false);
  });
  await t.test('Continue As Guest sessions can place and retrieve orders', async () => {
    const signup = await request('/signUpGuest', 'POST', { gender: 'other', dob: '2000-01-01' });
    assert.equal(signup.status, 201);
    const token = signup.headers.get('access-token');
    assert.ok(token);
    const body = { name: 'Guest Shopper', email: 'shopper@example.com', address: 'Test address', phone: '+441234567890', items: [{ id: 'product', quantity: 1 }] };
    const response = await request('/orders', 'POST', body, token);
    assert.equal(response.status, 201);
    const created = (await response.json()).data;
    assert.equal((await request(`/orders/${created.id}`, 'GET', null, token)).status, 200);
    assert.equal((await request(`/orders/${created.id}`, 'GET', null, guest)).status, 404);
  });
  await t.test('signed-in orders derive prices and ownership on the server', async () => {
    const body = { name: 'Alice', email: 'alice@example.com', address: 'Test address', phone: '+441234567890', items: [{ id: 'product', quantity: 2, price: 0 }], total: 0, user_id: 'bob' };
    const result = await request('/orders', 'POST', body, alice); assert.equal(result.status, 201); order = (await result.json()).data;
    assert.equal(order.total_minor, 2468); assert.equal(order.user_id, 'alice');
    assert.equal((await request(`/orders/${order.id}`, 'GET', null, bob)).status, 404);
    assert.equal((await request('/orders', 'GET', null, bob)).status, 200);
    assert.equal((await (await request('/orders', 'GET', null, bob)).json()).total, 0);
    assert.equal((await request('/orders', 'POST', { ...body, items: [] }, alice)).status, 400);
    assert.equal((await request('/orders', 'POST', { ...body, items: [{ id: 'missing', quantity: 1 }] }, alice)).status, 400);
    assert.equal((await request('/orders', 'POST', { ...body, items: [{ id: 'product', quantity: -1 }] }, alice)).status, 400);
    assert.equal((await request('/orders', 'POST', body, guest)).status, 201);
  });
  await t.test('only admins update tracking; invalid transitions and stale writes are rejected', async () => {
    const body = { status: 'confirmed', version: 0, carrier: 'Test carrier', tracking_number: 'TRACK1', estimated_delivery: '2026-12-01', note: 'Your order is confirmed.' };
    assert.equal((await request(`/admin/orders/${order.id}`, 'PUT', body, alice)).status, 401);
    assert.equal((await request(`/admin/orders/${order.id}`, 'PUT', body, alice, true)).status, 401);
    assert.equal((await request(`/orders/${order.id}`, 'PUT', body, alice)).status, 404);
    assert.equal((await request(`/admin/orders/${order.id}`, 'PUT', { ...body, status: 'delivered' }, adminToken, true)).status, 400);
    assert.equal((await request(`/admin/orders/${order.id}`, 'PUT', { ...body, estimated_delivery: '2026-02-30' }, adminToken, true)).status, 400);
    assert.equal((await request(`/admin/orders/${order.id}`, 'PUT', body, adminToken, true)).status, 200);
    assert.equal((await request(`/admin/orders/${order.id}`, 'PUT', body, adminToken, true)).status, 409);
    const detail = (await (await request(`/orders/${order.id}`, 'GET', null, alice)).json()).data;
    assert.equal(detail.status, 'confirmed'); assert.equal(detail.tracking_number, 'TRACK1'); assert.equal(detail.events.length, 2);
    const list = await request('/admin/orders?search=TRACK1&status=confirmed', 'GET', null, adminToken, true);
    assert.equal((await list.json()).total, 1);
  });
  await t.test('body scan persists recommendations and marks the account scanned', async () => {
    const response = await request('/bodyImage', 'POST', {email: 'alice@example.com', bodyImage: 'data:image/png;base64,dGVzdA=='}, alice);
    assert.equal(response.status, 201);
    const user = await response.json(); assert.equal(user.isBodyScanned, true); assert.equal(user.recommendedSize, 'M');
    const image = await prisma.user_body_image.findUnique({where:{user_id:'alice'}});
    assert.equal(image.recommended_size, 'M'); assert.equal(image.recommended_colors, 'Blue, Green'); assert.equal(image.recommended_shirts, 'product');
    assert.equal((await request('/bodyImage','POST',{email:'alice@example.com',bodyImage:'data:image/png;base64,dGVzdA=='},alice)).status,409);
  });
  await t.test('unavailable image analysis leaves the account unscanned and saves no image', async () => {
    scanUnavailable = true;
    const response = await request('/bodyImage', 'POST', {email: 'bob@example.com', bodyImage: 'data:image/png;base64,dGVzdA=='}, bob);
    assert.equal(response.status, 502);
    assert.equal(await prisma.user_body_image.findUnique({where:{user_id:'bob'}}), null);
    assert.equal((await prisma.user.findUnique({where:{id:'bob'}})).is_body_scanned, false);
  });
  await t.test('a valid scan replaces an old Unknown result only for the signed-in user', async () => {
    await prisma.user.update({ where: { id: 'bob' }, data: { is_body_scanned: true } });
    await prisma.user_body_image.create({ data: {
      user_id: 'bob', body_image: 'old', recommended_size: 'Unknown',
      recommended_colors: 'Unknown', recommended_shirts: 'None',
    } });
    scanUnavailable = false;
    const response = await request('/bodyImage', 'POST', {
      email: 'alice@example.com', bodyImage: 'data:image/png;base64,dGVzdA==',
    }, bob);
    assert.equal(response.status, 200);
    const body = await response.json();
    assert.equal(body.id, 'bob');
    assert.equal(body.recommendedCategory.id, 'cat');
    assert.equal((await prisma.user_body_image.findUnique({ where: { user_id: 'bob' } })).recommended_size, 'M');
  });
  let resetToken;
  await t.test('recovery uses a generic response and sends an expiring token without exposing it in API', async () => {
    const result = await request('/user/forgetPassword', 'POST', { email: 'ALICE@example.com' }); assert.equal(result.status, 200);
    const unknown = await request('/user/forgetPassword', 'POST', { email: 'unknown@example.com' }); assert.deepEqual(await unknown.json(), await result.json());
    assert.equal(emails.length, 1); resetToken = emails[0].message.match(/token=([a-f0-9]{64})/)[1];
    const row = await prisma.password_reset.findFirst(); assert.notEqual(row.token_hash, resetToken);
    assert.equal((await request('/user/forgetPassword', 'POST', { email: 'ALICE@example.com' })).status, 429);
    assert.equal((await request('/user/resetPassword', 'POST', { token: alice, password: 'Changed123' })).status, 400);
  });
  await t.test('reset works in a fresh browser; email cannot target a different user; token is single-use', async () => {
    assert.equal((await request('/user/resetPassword', 'POST', { token: resetToken, password: 'short' })).status, 400);
    const body = { token: resetToken, password: 'Changed123', email: 'bob@example.com' };
    const responses = await Promise.all([request('/user/resetPassword', 'POST', body), request('/user/resetPassword', 'POST', body)]);
    assert.deepEqual(responses.map(r => r.status).sort(), [200, 400]);
    const aliceCredentials = await prisma.user_credential.findUnique({ where: { user_email: 'alice@example.com' } });
    const bobCredentials = await prisma.user_credential.findUnique({ where: { user_email: 'bob@example.com' } });
    assert.equal(await verifyPassword('Changed123', aliceCredentials.password_hash), true); assert.equal(bobCredentials.password_hash, originalHash);
    assert.equal((await request('/user/resetPassword', 'POST', body)).status, 400);
    const row = await prisma.password_reset.findFirst();
    await prisma.password_reset.update({ where: { token_hash: row.token_hash }, data: { used_at: null, expires_at: new Date(Date.now() - 1000) } });
    assert.equal((await request('/user/resetPassword', 'POST', body)).status, 400);
  });
});
