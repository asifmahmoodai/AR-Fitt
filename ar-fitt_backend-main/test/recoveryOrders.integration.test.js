// Isolated PostgreSQL integration tests. Creates and drops a temporary schema;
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
import { TryOnController } from '../adapters/express/controllers/TryOnController.js';
import { StorePortalController } from '../adapters/express/controllers/StorePortalController.js';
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
import { AdminProductController } from '../adapters/express/controllers/AdminProductController.js';
import { AdminUserController } from '../adapters/express/controllers/AdminUserController.js';
import { buildAdminProductController } from '../frameworks/admin_product/index.js';
import { buildAdminUserController } from '../frameworks/admin_user/index.js';
const config = { SIGN_ACCESS_TOKEN_PRIVATE_KEY: 'isolated-integration-test-secret', SIGN_REFRESH_TOKEN_PRIVATE_KEY: 'isolated-refresh-secret', SERVER_HOST_URL: 'http://test-api', ALLOWED_ORIGIN_URL: 'http://test-app', FORGET_PASSWORD_URL: 'http://test-app/reset-password?token=%s', FORGET_PASSWORD_EMAIL_SENDER: 'test@example.com', EMAIL_SERVICE_API_KEY_VALUE: 'mocked' };

test('password recovery and order lifecycle against isolated PostgreSQL', async t => {
  const schema = `arfitt_test_${Date.now()}`;
  const connectionString = process.env.DATABASE_URL;
  const sql = new pg.Client({ connectionString });
  await sql.connect();
  let prisma;
  t.after(async () => {
    if (prisma) await prisma.$disconnect();
    try {
      await sql.query('RESET search_path');
      await sql.query(`DROP SCHEMA IF EXISTS "${schema}" CASCADE`);
    }
    finally { await sql.end(); }
  });
  await sql.query(`CREATE SCHEMA "${schema}"`);
  await sql.query(`SET search_path TO "${schema}"`);
  for (const migration of ['20260709165030_init', '20261106160000_password_recovery_orders', '20261201160000_try_on_trials', '20261203120000_store_inventory', '20261211150000_store_portal']) {
    await sql.query(await readFile(new URL(`../prisma/migrations/${migration}/migration.sql`, import.meta.url), 'utf8'));
  }
  prisma = new PrismaClient({ adapter: new PrismaPg({ connectionString }, { schema }) });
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
  StorePortalController.registerRoutes(app);
  TryOnController.registerRoutes(app);
  AdminProductController.registerRoutes(app, buildAdminProductController);
  AdminUserController.registerRoutes(app, buildAdminUserController);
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
  await t.test('admins can provision accounts, manage stores and retry atomic inventory imports', async () => {
    const adminRequest = (path, method, body) => request(path, method, body, adminToken, true);
    const account = { firstName: 'New', lastName: 'User', email: 'new@example.com', gender: 'other', dob: '2000-03-01', password: 'Example123', tryOnLimit: 7 };
    assert.equal((await request('/admin/users', 'POST', account)).status, 401);
    const createdUser = await adminRequest('/admin/users', 'POST', account);
    assert.equal(createdUser.status, 201);
    const { id: userId } = (await createdUser.json()).data;
    assert.equal((await prisma.try_on_trial.findUnique({ where: { user_id: userId } })).limit, 7);
    assert.equal((await adminRequest('/admin/users/' + userId, 'PUT', { email: 'changed@example.com' })).status, 200);
    const credential = await prisma.user_credential.findUnique({ where: { user_email: 'changed@example.com' } });
    assert.ok(await verifyPassword(account.password, credential.password_hash));
    assert.equal((await adminRequest('/admin/users/' + userId, 'DELETE')).status, 200);
    assert.equal(await prisma.user_credential.findUnique({ where: { user_email: 'changed@example.com' } }), null);

    const createdStore = await adminRequest('/admin/stores', 'POST', { name: 'Example Store' });
    assert.equal(createdStore.status, 201);
    const { id } = (await createdStore.json()).data;
    const storePath = '/admin/stores/' + id;
    const importPath = storePath + '/inventory/import';
    const item = { sku: 'EX-001', name: 'Example Shirt', brand: 'Example', price: '24.50', currency: 'GBP', quantity: 12 };
    assert.equal((await adminRequest(importPath, 'POST', { categoryId: 'cat', rows: [item, { ...item, quantity: -1 }] })).status, 400);
    assert.equal(await prisma.inventory_item.count({ where: { store_id: id } }), 0);
    assert.equal((await adminRequest(importPath, 'POST', { categoryId: 'cat', rows: [item] })).status, 200);
    await prisma.inventory_category.create({ data: { id: 'bulk-category', name: 'Bulk Category', type: 'Apparel', created_at: new Date() } });
    const illustrated = { ...item, sku: 'EX-002', category: 'bulk category', imageUrl: 'https://example.com/shirt.jpg' };
    assert.equal((await adminRequest(importPath, 'POST', { rows: [{ ...item, category: 'cat' }, illustrated] })).status, 200);
    const imported = await prisma.inventory_item.findUnique({
      where: { store_id_sku: { store_id: id, sku: illustrated.sku } },
      include: { imageUrls: true },
    });
    assert.equal(imported.category_id, 'bulk-category');
    assert.equal(imported.imageUrls[0].image_url, illustrated.imageUrl);
    assert.equal((await adminRequest(importPath, 'POST', { rows: [{ ...illustrated, category: 'unknown' }] })).status, 400);
    assert.equal((await adminRequest('/admin/products/' + imported.id, 'DELETE')).status, 200);
    await prisma.inventory_category.delete({ where: { id: 'bulk-category' } });
    const storeImport = '/stores/' + id + '/inventory/import';
    const batch = { categoryId: 'cat', rows: [item] };
    assert.equal((await request(storeImport, 'POST', batch)).status, 401);
    const keyPath = storePath + '/inventory-key';
    const keyResponse = await adminRequest(keyPath, 'POST');
    assert.equal(keyResponse.status, 200);
    const { key } = (await keyResponse.json()).data;
    assert.equal((await request(storeImport, 'POST', batch, key)).status, 200);
    assert.equal((await request('/stores/other/inventory/import', 'POST', batch, key)).status, 401);
    assert.equal((await adminRequest(keyPath, 'DELETE')).status, 200);
    assert.equal((await request(storeImport, 'POST', batch, key)).status, 401);
    assert.equal((await adminRequest(importPath, 'POST', { categoryId: 'cat', rows: [{ ...item, quantity: 5 }] })).status, 200);
    const products = await prisma.inventory_item.findMany({ where: { store_id: id } });
    assert.equal(products.length, 1);
    assert.equal(products[0].quantity, 5);
    const productPath = '/admin/products/' + products[0].id;
    assert.equal((await adminRequest(productPath, 'PUT', { quantity: 4, sizes: ['M'] })).status, 200);
    assert.equal((await adminRequest(storePath, 'DELETE')).status, 409);
    assert.equal((await adminRequest(productPath, 'DELETE')).status, 200);
    assert.equal((await adminRequest(storePath, 'DELETE')).status, 204);
  });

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
    assert.deepEqual(await (await request('/recommendations/scan-status', 'GET', null, guest)).json(), { hasSavedScan: true, hasProfile: true });
    assert.deepEqual(await (await request('/recommendations/scan-status', 'GET', null, bob)).json(), { hasSavedScan: false, hasProfile: false });
    const catalogue=await request('/category/inventoryItems?categoryID=cat&userid=guest','GET',null,guest);
    assert.equal(catalogue.status,200); assert.ok((await catalogue.json()).message.length>4);
  });
  await t.test('interest picks apply the saved size after separating jeans from other pants', async () => {
    await prisma.inventory_category.createMany({ data: [
      { id: 'test-trousers', name: 'Pants', type: 'Apparel', created_at: new Date() },
      { id: 'test-denim', name: 'Jeans', type: 'apparel', created_at: new Date() },
    ] });
    const products = [
      { id: 'blue-denim', category_id: 'test-trousers', name: 'Blue Jeans', size: 'Medium' },
      { id: 'green-denim', category_id: 'test-trousers', name: 'Green Jeans', size: 'Small' },
      { id: 'cotton-pants', category_id: 'test-trousers', name: 'Cotton Pants', size: 'Medium' },
      { id: 'straight-fit', category_id: 'test-denim', name: 'Indigo Straight Fit', size: 'Medium' },
    ];
    await prisma.inventory_item.createMany({ data: products.map(({ size, ...item }) => ({
      ...item, brand: 'Test', price: '10.00', currency: 'GBP', lens_id: '',
    })) });
    await prisma.inventory_item_size.createMany({ data: products.map(({ id, size }) => ({ id: `${id}-size`, item_id: id, size })) });

    const picks = await request('/recommendations?interest=apparels-Jeans', 'GET', null, guest);
    assert.equal(picks.status, 200);
    const jeans = await picks.json();
    assert.equal(jeans.hasProfile, true);
    assert.deepEqual(jeans.data.map(item => item.id), ['blue-denim', 'straight-fit']);
    const pants = await (await request('/recommendations?interest=apparels-Pants', 'GET', null, guest)).json();
    assert.deepEqual(pants.data.map(item => item.id), ['cotton-pants']);
    const missingScan = await (await request('/recommendations?interest=apparels-Jeans', 'GET', null, bob)).json();
    assert.equal(missingScan.hasProfile, false);
    assert.deepEqual(missingScan.data, []);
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
    const status = await request('/recommendations/scan-status', 'GET', null, bob);
    assert.deepEqual(await status.json(), { hasSavedScan: true, hasProfile: false });
    const recommendations = await (await request('/recommendations?categoryID=cat', 'GET', null, bob)).json();
    assert.equal(recommendations.hasSavedScan, true);
    assert.equal(recommendations.hasProfile, false);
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
  await t.test('recovery reports missing accounts and sends an expiring token without exposing it in API', async () => {
    const result = await request('/user/forgetPassword', 'POST', { email: 'ALICE@example.com' }); assert.equal(result.status, 200);
    assert.deepEqual(await result.json(), { message: 'A reset link was sent. Check your inbox and spam folder. The link expires in 30 minutes.' });
    const unknown = await request('/user/forgetPassword', 'POST', { email: 'unknown@example.com' });
    assert.equal(unknown.status, 404);
    assert.deepEqual(await unknown.json(), { message: 'No account exists for this email address.' });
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

  await t.test('personal try-on checks the signed-in subscriber without spending a catalogue trial', async () => {
    const path = '/try-on/personal/access';
    assert.equal((await request(path)).status, 401);
    assert.equal((await request(path, 'GET', null, guest)).status, 401);
    const before = await prisma.try_on_trial.findUnique({ where: { user_id: 'alice' } });
    const allowed = await request(path, 'GET', null, alice);
    assert.equal(allowed.status, 200);
    assert.equal(allowed.headers.get('cache-control'), 'no-store');
    assert.deepEqual(await allowed.json(), { allowed: true });
    assert.deepEqual(await prisma.try_on_trial.findUnique({ where: { user_id: 'alice' } }), before);

    await prisma.user.update({ where: { id: 'alice' }, data: { is_subscribed: false } });
    assert.equal((await request(path, 'GET', null, alice)).status, 402);
    await prisma.user.update({ where: { id: 'alice' }, data: { is_subscribed: true, is_verified: false } });
    assert.equal((await request(path, 'GET', null, alice)).status, 403);
  });

  await t.test('store logins isolate inventory and customers by store', async () => {
    const adminRequest = (path, method, body) => request(path, method, body, adminToken, true);
    const portal = '/store-portal';
    const password = 'TestStorePassword123';
    const firstLogin = { email: 'first-store@example.com', password };
    const secondLogin = { email: 'second-store@example.com', password };
    const createStore = (name, loginEmail) => adminRequest('/admin/stores', 'POST', { name, loginEmail, password });
    const firstResponse = await createStore('First Store', firstLogin.email.toUpperCase());
    assert.equal(firstResponse.status, 201);
    const first = (await firstResponse.json()).data;
    const secondResponse = await createStore('Second Store', secondLogin.email);
    assert.equal(secondResponse.status, 201);
    const second = (await secondResponse.json()).data;
    assert.equal((await createStore('Duplicate', firstLogin.email)).status, 409);

    assert.equal((await request(portal + '/customers')).status, 401);
    assert.equal((await request(portal + '/inventory', 'GET', null, adminToken)).status, 401);
    assert.equal((await request(portal + '/login', 'POST', { ...firstLogin, password: 'wrong password' })).status, 401);
    const signIn = async credentials => {
      const response = await request(portal + '/login', 'POST', credentials);
      assert.equal(response.status, 200);
      assert.equal(response.headers.get('cache-control'), 'no-store');
      return (await response.json()).data.token;
    };
    const firstToken = await signIn(firstLogin);
    const secondToken = await signIn(secondLogin);
    const storeRequest = (path, method, body) => request(portal + path, method, body, firstToken);
    const profile = (await (await storeRequest('/profile')).json()).data;
    assert.equal(profile.id, first.id);
    assert.equal(profile.login_password_hash, undefined);
    assert.equal((await request('/admin/products')).status, 401);
    assert.equal((await request('/admin/products', 'GET', null, firstToken, true)).status, 401);
    assert.equal((await request('/admin/stores/' + second.id, 'PUT', { name: 'Changed' }, firstToken, true)).status, 401);

    const item = { sku: 'SHARED-SKU', name: 'First product', category: 'cat', brand: 'Test', price: '10', currency: 'GBP', quantity: 3 };
    assert.equal((await storeRequest('/inventory/import', 'POST', { rows: [item] })).status, 200);
    assert.equal((await request(portal + '/inventory/import', 'POST', { rows: [{ ...item, name: 'Second product' }] }, secondToken)).status, 200);
    const firstItems = (await (await storeRequest('/inventory?store_id=' + second.id)).json()).data;
    assert.equal(firstItems.length, 1);
    assert.equal(firstItems[0].name, item.name);
    const secondItem = await prisma.inventory_item.findUnique({
      where: { store_id_sku: { store_id: second.id, sku: item.sku } },
    });
    assert.equal((await storeRequest('/inventory/' + secondItem.id + '/stock', 'PUT', { quantity: 99 })).status, 404);
    assert.equal((await storeRequest('/inventory/' + firstItems[0].id + '/stock', 'PUT', { quantity: 7 })).status, 204);
    const secondItems = (await (await request(portal + '/inventory', 'GET', null, secondToken)).json()).data;
    assert.deepEqual(secondItems.map(({ name, quantity }) => [name, quantity]), [['Second product', 3]]);

    const order = (email, ids) => request('/orders', 'POST', {
      name: 'Test Shopper', email, address: 'Test Address', phone: '+441234567890',
      items: ids.map(id => ({ id, quantity: 1 })),
    });
    assert.equal((await order('FIRST-SHOPPER@example.com', [firstItems[0].id])).status, 201);
    assert.equal((await order('first-shopper@example.com', [firstItems[0].id])).status, 201);
    assert.equal((await order('second-shopper@example.com', [secondItem.id])).status, 201);
    assert.equal((await order('both@example.com', [firstItems[0].id, secondItem.id])).status, 201);
    const customers = async token => {
      const response = await request(portal + '/customers', 'GET', null, token);
      assert.equal(response.status, 200);
      assert.equal(response.headers.get('cache-control'), 'no-store');
      return (await response.json()).data.map(record => record.email).sort();
    };
    assert.deepEqual(await customers(firstToken), ['both@example.com', 'first-shopper@example.com']);
    assert.deepEqual(await customers(secondToken), ['both@example.com', 'second-shopper@example.com']);

    assert.equal((await adminRequest('/admin/stores/' + first.id, 'PUT', {
      name: first.name, loginEmail: firstLogin.email, password: 'RotatedStorePassword123',
    })).status, 200);
    assert.equal((await storeRequest('/profile')).status, 401);
    const rotatedToken = await signIn({ ...firstLogin, password: 'RotatedStorePassword123' });
    assert.equal((await request(portal + '/logout', 'POST', null, rotatedToken)).status, 204);
    assert.equal((await request(portal + '/profile', 'GET', null, rotatedToken)).status, 401);
    assert.equal((await adminRequest('/admin/stores/' + second.id, 'PUT', { name: second.name, disableLogin: true })).status, 200);
    assert.equal((await request(portal + '/profile', 'GET', null, secondToken)).status, 401);
  });
});
