'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const P = require('../public/parser.js');

const TODAY = new Date(2026, 10, 28); // Saturday 28 Nov 2026

test('full Hinglish order', () => {
  const { order } = P.extractOrder('Riya ka blue suit banana hai. Chest 36, waist 30, sleeves 22 inches, neck round rakhna aur Friday tak ready kar dena.', TODAY);
  assert.equal(order.customer, 'Riya');
  assert.equal(order.garment, 'Suit');
  assert.equal(order.color, 'Blue');
  assert.deepEqual(order.measurements, { chest: { value: 36, unit: 'inch' }, waist: { value: 30, unit: 'inch' }, sleeve: { value: 22, unit: 'inch' } });
  assert.deepEqual(order.notes, ['Round neck']);
  assert.equal(order.delivery, '2026-12-04');
});

test('Hindi number words and fractions', () => {
  const { order } = P.extractOrder('Sharma ji ka kurta, lambai chalis, chhati saadhe baais, bazu sava 24, kamar paune 33', TODAY);
  assert.equal(order.customer, 'Sharma ji');
  assert.equal(order.measurements.length.value, 40);
  assert.equal(order.measurements.chest.value, 22.5);
  assert.equal(order.measurements.sleeve.value, 24.25);
  assert.equal(order.measurements.waist.value, 32.75);
});

test('Devanagari input from hi-IN speech', () => {
  const { order } = P.extractOrder('रिया का सूट, छाती 36, कमर 30, शुक्रवार तक', TODAY);
  assert.equal(order.customer, 'Riya');
  assert.equal(order.garment, 'Suit');
  assert.equal(order.measurements.chest.value, 36);
  assert.equal(order.measurements.waist.value, 30);
  assert.equal(order.delivery, '2026-12-04');
});

test('English order with advance and next week', () => {
  const { order } = P.extractOrder('Make a white cotton shirt for Rahul, chest 40, sleeves 24, length 30, delivery next week, advance 300, phone 98765 43210', TODAY);
  assert.equal(order.customer, 'Rahul');
  assert.equal(order.garment, 'Shirt');
  assert.equal(order.fabric, 'Cotton');
  assert.equal(order.advance, 300);
  assert.equal(order.phone, '9876543210');
  assert.equal(order.delivery, '2026-12-05');
});

test('dates', () => {
  const d = (s) => P.parseDate(P.normalize(s), TODAY);
  assert.equal(d('kal tak'), '2026-11-29');
  assert.equal(d('parson'), '2026-11-30');
  assert.equal(d('5 tarikh'), '2026-12-05');
  assert.equal(d('25 tarikh'), '2026-12-25');
  assert.equal(d('12 december'), '2026-12-12');
  assert.equal(d('teen din mein'), '2026-12-01');
  assert.equal(d('shanivar ko'), '2026-12-05');
});

test('centimetres and glued units', () => {
  const { order } = P.extractOrder('chest 92cm, waist 30inch', TODAY);
  assert.deepEqual(order.measurements.chest, { value: 92, unit: 'cm' });
  assert.deepEqual(order.measurements.waist, { value: 30, unit: 'inch' });
});

test('"do" as a verb is not the number 2', () => {
  const { order } = P.extractOrder('kurta bana do, chest 38', TODAY);
  assert.equal(order.measurements.chest.value, 38);
  assert.equal(P.normalize('kar do'), 'kar do');
});

test('intents', () => {
  const i = (s) => P.classify(s, TODAY).intent;
  assert.equal(i('Kal kin customers ke kapde deliver karne hain?'), 'deliveries');
  assert.equal(i('Riya ke last suit ki measurements kya thi?'), 'measurements');
  assert.equal(i('Riya ka suit ready hai'), 'mark_ready');
  assert.equal(i('Meena ka blouse le gayi'), 'mark_delivered');
  assert.equal(i('Amit ne 500 advance diya'), 'payment');
  assert.equal(i('Sharma ji ka order kab tak ready hona tha?'), 'status');
  assert.equal(i('Riya ka suit Friday tak ready kar dena, chest 36'), 'new_order');
  assert.equal(i('haan sahi hai'), 'yes');
  assert.equal(i('ruko'), 'cancel');
  assert.equal(i('...'), 'noise');
});

test('yes / no words', () => {
  ['haan', 'haan ji', 'theek hai', 'sahi hai', 'yes', 'ok', 'bilkul', 'save kar do', 'हाँ'].forEach((s) => assert.ok(P.isYes(P.normalize(s)), s));
  ['nahi', 'nahi, waist 31', 'no', 'galat hai'].forEach((s) => assert.ok(P.isNo(P.normalize(s)), s));
});

test('hundreds and thousands', () => {
  assert.equal(P.normalize('kamar teen sau'), 'kamar 300');
  assert.equal(P.normalize('paanch sau advance'), '500 advance');
  assert.equal(P.normalize('do hazaar total'), '2000 total');
});

test('range check suggests the likely value', () => {
  assert.deepEqual(P.rangeIssue('waist', { value: 300, unit: 'inch' }), { key: 'waist', value: 300, suggestion: 30 });
  assert.equal(P.rangeIssue('waist', { value: 30, unit: 'inch' }), null);
  assert.equal(P.rangeIssue('chest', { value: 92, unit: 'cm' }), null);
});
