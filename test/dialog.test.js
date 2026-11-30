'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const D = require('../public/dialog.js');

function memoryStore(seed) {
  const orders = (seed || []).map((o) => Object.assign({}, o));
  let id = 100;
  return {
    orders,
    list: async () => orders.map((o) => Object.assign({}, o)),
    create: async (o) => { const x = Object.assign({}, o, { id: ++id, createdAt: new Date().toISOString() }); orders.push(x); return Object.assign({}, x); },
    update: async (i, p) => { const o = orders.find((x) => x.id === i); Object.assign(o, p); return Object.assign({}, o); }
  };
}
const NOW = () => new Date(2026, 10, 28, 11, 0);
const SEED = [
  { id: 1, customer: 'Amit', phone: '9876543210', garment: 'Shirt', delivery: '2026-11-29', status: 'stitching', price: 800, advance: 200, measurements: { chest: { value: 40, unit: 'inch' } }, createdAt: '2026-11-20T10:00:00Z' },
  { id: 2, customer: 'Meena', garment: 'Blouse', delivery: '2026-11-29', status: 'received', measurements: { chest: { value: 34, unit: 'inch' } }, createdAt: '2026-11-21T10:00:00Z' },
  { id: 3, customer: 'Priya Sharma', garment: 'Kurti', delivery: '2026-11-28', status: 'stitching', measurements: { chest: { value: 36, unit: 'inch' } }, createdAt: '2026-11-22T10:00:00Z' },
  { id: 4, customer: 'Priya Verma', garment: 'Salwar suit', delivery: '2026-12-02', status: 'received', measurements: { chest: { value: 38, unit: 'inch' } }, createdAt: '2026-11-23T10:00:00Z' },
  { id: 5, customer: 'Kavita', garment: 'Lehenga', delivery: '2026-11-27', status: 'stitching', measurements: {}, createdAt: '2026-11-18T10:00:00Z' }
];

test('new order → read back → correction → yes → saved', async () => {
  const store = memoryStore(SEED);
  const a = D.createAgent({ store, now: NOW });
  let r = await a.handle('Riya ka blue suit banana hai. Chest 36, waist 30, sleeves 22 inches, neck round rakhna aur Friday tak ready kar dena.');
  assert.equal(r.mode, 'confirm');
  assert.match(r.say, /Riya, blue suit\. Chest 36, Waist 30, Sleeve 22 inch\. Round neck\. Delivery Friday, 4 December\. Sahi hai\?/);
  r = await a.handle('nahi, waist 31');
  assert.equal(r.say, 'Waist 31 kar diya. Ab sahi hai?');
  assert.deepEqual(r.changed.map((c) => c.key), ['m.waist']);
  r = await a.handle('haan');
  assert.equal(r.mode, 'idle');
  assert.match(r.say, /Order save ho gaya\. Order number 101/);
  const saved = store.orders.find((o) => o.id === 101);
  assert.equal(saved.measurements.waist.value, 31);
  assert.equal(saved.delivery, '2026-12-04');
});

test('asks for missing fields one at a time', async () => {
  const a = D.createAgent({ store: memoryStore(SEED), now: NOW });
  let r = await a.handle('kurta banana hai, chest 38');
  assert.equal(r.say, 'Customer ka naam kya hai?');
  r = await a.handle('Rohit');
  assert.equal(r.say, 'Delivery kab tak chahiye?');
  r = await a.handle('pata nahi');
  assert.match(r.say, /Date samajh nahi aayi/);
  r = await a.handle('parson');
  assert.match(r.say, /Rohit, kurta\. Chest 38 inch\. Delivery Monday, 30 November\. Sahi hai\?/);
});

test('unrealistic number is checked, undo works', async () => {
  const a = D.createAgent({ store: memoryStore(SEED), now: NOW });
  let r = await a.handle('Sharma ji ka kurta, lambai 40, kamar 300, kal tak');
  assert.equal(r.say, 'Waist 300 hai ya 30?');
  r = await a.handle('30');
  assert.equal(r.mode, 'confirm');
  r = await a.handle('lambai 42');
  assert.equal(r.say, 'Length 42 kar diya. Ab sahi hai?');
  r = await a.handle('galat hai, pehle wala theek tha');
  assert.match(r.say, /Pehle wala wapas kar diya\. .*Length 40/);
});

test('deliveries for tomorrow and today with late orders', async () => {
  const a = D.createAgent({ store: memoryStore(SEED), now: NOW });
  let r = await a.handle('Kal kin customers ke kapde deliver karne hain?');
  assert.equal(r.say, 'Kal 2 delivery hain: Amit ki shirt, Meena ka blouse.');
  r = await a.handle('aaj ki deliveries batao');
  assert.equal(r.say, 'Aaj 1 delivery hai: Priya Sharma ki kurti. Aur 1 order late hai: Kavita ka lehenga.');
});

test('ambiguous name asks which one', async () => {
  const a = D.createAgent({ store: memoryStore(SEED), now: NOW });
  let r = await a.handle('Priya ke naap batao');
  assert.equal(r.say, 'Priya Sharma ya Priya Verma?');
  r = await a.handle('Verma');
  assert.match(r.say, /Priya Verma ke salwar suit ke naap: Chest 38/);
});

test('mark ready → WhatsApp, payment with balance', async () => {
  const store = memoryStore(SEED);
  const a = D.createAgent({ store, now: NOW, shopName: 'Gupta Tailors' });
  let r = await a.handle('Amit ki shirt ready hai');
  assert.match(r.say, /Amit ki shirt ready mark kar diya\. Customer ko WhatsApp message bhejoon\?/);
  r = await a.handle('haan bhej do');
  assert.equal(r.action.type, 'whatsapp');
  assert.match(r.action.url, /^https:\/\/wa\.me\/919876543210\?text=/);
  assert.match(r.action.message, /Gupta Tailors/);
  r = await a.handle('Amit ne 500 advance diya');
  assert.equal(r.say, 'Amit ka ₹500 advance likh liya. Kul advance ₹700. Baaki ₹100 lena hai.');
});

test('cancel keeps a draft that can be resumed', async () => {
  const a = D.createAgent({ store: memoryStore(SEED), now: NOW });
  await a.handle('Neha ka blouse, chest 34, kal tak');
  let r = await a.handle('ruko');
  assert.equal(r.mode, 'idle');
  assert.match(r.say, /Draft rakh liya/);
  r = await a.handle('draft wapas lao');
  assert.equal(r.mode, 'confirm');
  assert.match(r.say, /Neha, blouse/);
});

test('repeat customer gets previous measurements', async () => {
  const a = D.createAgent({ store: memoryStore(SEED), now: NOW });
  const r = await a.handle('Meena ka ek aur blouse, Friday tak');
  assert.match(r.say, /^Meena ke pichle naap le liye\. Meena, blouse\. Chest 34/);
});

test('English in, English out; noise and low confidence', async () => {
  const a = D.createAgent({ store: memoryStore(SEED), now: NOW });
  let r = await a.handle('Make a white shirt for Rahul, chest 40, sleeves 24, delivery next week');
  assert.match(r.say, /Rahul, white shirt\. Chest 40, Sleeve 24 inches\. Delivery Saturday, 5 December\. Is this correct\?/);
  r = await a.handle('yes');
  assert.match(r.say, /^Order saved\./);
  r = await a.handle('', {});
  assert.match(r.say, /couldn't hear/);
  r = await a.handle('chest 40 waist 30', { confidence: 0.2 });
  assert.match(r.say, /couldn't hear/);
});
