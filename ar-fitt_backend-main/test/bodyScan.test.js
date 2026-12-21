import test from 'node:test';
import assert from 'node:assert/strict';
import { Hono } from 'hono';
import { UserBodyImageController, parseBodyRecommendations } from '../adapters/express/controllers/UserBodyImageController.js';
const reply = 'Size = M\nSkin tone = Neutral\nRecommended shirt colors = Blue, Green\nRecommended shirts = product-1, product-2';
function setup({ upstream = async () => Response.json({ recommendations: reply }), status = 201, missingUser = false } = {}) {
  const calls = [];
  const user = { id: 'scan-user', email: 'scan@example.com', first_name: 'Test', last_name: 'User', is_body_scanned: false };
  const useCase = { execute: async (...args) => { calls.push(args); user.is_body_scanned = status < 400; return { getStatusCode: () => status, getResponseMessage: () => ({ message: 'Scan already exists.' }) }; } };
  const controller = new UserBodyImageController(useCase, null, null, null, null,
    { verifyToken: (types, req, res, next) => { req.userType = 'registered_user_type'; req.userId = 'scan-user'; return next(); } },
    { addCommonHeaders: (req, res, next) => next() },
    { validate: (req, res, next) => next() }, null, null,
    { user: { findUnique: async () => missingUser ? null : user }, inventory_item: { findMany: async () => [
      { id: 'product-1', name: 'Blue Shirt', category: { id: 'shirts', name: 'Shirts' }, colors: [{ color: 'Blue' }], sizes: [{ size: 'M' }] },
      { id: 'product-2', name: 'Green Shirt', colors: [{ color: 'Green' }], sizes: [{ size: 'M' }] },
    ] } },
    { RECOMMENDATION_SERVICE_URL: 'http://127.0.0.1:5000/recommend' });
  controller.fetch = upstream;
  const app = new Hono(); UserBodyImageController.registerRoutes(app, () => controller);
  const post = () => app.request('/bodyImage', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ email: user.email, bodyImage: 'data:image/png;base64,test' }) });
  return { post, calls };
}
test('body scan returns the saved user and all recommendation fields', async () => {
  const {post,calls} = setup({ upstream: async (url, options) => { assert.equal(url,'http://127.0.0.1:5000/recommend'); assert.ok(options.signal); assert.equal(JSON.parse(options.body).products[0].id, 'product-1'); return Response.json({recommendations:reply}); } });
  const result = await post(); assert.equal(result.status,201); const user=await result.json();
  assert.equal(user.isBodyScanned,true); assert.equal(user.recommendedSize,'M'); assert.deepEqual(user.recommendedCategory,{id:'shirts',name:'Shirts'});
  assert.deepEqual(calls[0].slice(3),['M','Blue, Green','product-1, product-2']);
});
test('provider outages and malformed replies do not save a scan or report success', async () => {
  for (const upstream of [async()=>Response.json({error:'retired model'},{status:502}), async()=>Response.json({recommendations:'No usable result'}), async()=>{throw new TypeError('fetch failed');}]) {
    const {post,calls}=setup({upstream});const result=await post();assert.equal(result.status,502);assert.equal(calls.length,0);assert.match((await result.json()).message,/try again/i);
  }
});
test('local and upstream scan timeouts return a retryable response', async () => {
  for (const upstream of [
    async () => { throw new DOMException('Timeout', 'TimeoutError'); },
    async () => new Response(null, { status: 504 }),
  ]) {
    const { post, calls } = setup({ upstream });
    const response = await post();
    assert.equal(response.status, 504);
    assert.match((await response.json()).message, /timed out/i);
    assert.equal(calls.length, 0);
  }
});
test('storage failures retain their actual error instead of returning a user success payload',async()=>{
 const {post}=setup({status:409});const result=await post();assert.equal(result.status,409);assert.equal((await result.json()).message,'Scan already exists.');
});
test('unknown accounts are rejected before requesting AI analysis',async()=>{
 const {post}=setup({missingUser:true,upstream:async()=>{throw new Error('must not call');}});assert.equal((await post()).status,404);
});
test('recommendation parsing accepts markdown labels and rejects missing fields',()=>{
 assert.equal(parseBodyRecommendations(reply.replace('Size','**Size**')).size,'M');assert.throws(()=>parseBodyRecommendations('Size = M'));assert.throws(()=>parseBodyRecommendations(null));
});
test('new scans save only current catalogue IDs, dropping invented IDs and duplicates', async () => {
 const {post,calls}=setup({upstream:async()=>Response.json({recommendations:'Size = M\nRecommended shirt colors = Blue\nRecommended shirts = missing-id, product-2, product-1, product-2'})});
 assert.equal((await post()).status,201); assert.equal(calls[0][5],'product-2, product-1');
});

test('unusable photos do not save a scan', async () => {
  for (const upstream of [
    async () => Response.json({error:'Retake'}, {status:422}),
    async () => Response.json({recommendations:reply.replace('Size = M', 'Size = Unknown')}),
  ]) {
    const {post,calls}=setup({upstream});
    const response=await post();
    assert.equal(response.status,422);
    assert.match((await response.json()).message,/head to feet/);
    assert.equal(calls.length,0);
  }
});
