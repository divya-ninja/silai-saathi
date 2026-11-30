/*
 * Silai Saathi server — no dependencies, Node 18+.
 *  - serves the app from /public
 *  - stores orders in data/orders.json
 *  - proxies audio to the Wispr Flow API when WISPR_API_KEY is set
 */
'use strict';
const http = require('http');
const fs = require('fs');
const path = require('path');

loadDotEnv(path.join(__dirname, '.env'));

const PORT = Number(process.env.PORT || 3000);
const DATA_DIR = process.env.DATA_DIR || path.join(__dirname, 'data');
const DB_FILE = path.join(DATA_DIR, 'orders.json');
const PUBLIC_DIR = path.join(__dirname, 'public');
const WISPR_API_KEY = (process.env.WISPR_API_KEY || '').trim();
const WISPR_API_URL = process.env.WISPR_API_URL || 'https://platform-api.wisprflow.ai/api/v1/dash/api';
const SHOP_NAME = process.env.SHOP_NAME || 'Silai Saathi Tailors';
const SEED_DEMO = process.env.SEED_DEMO !== 'false';
const MAX_BODY = 30 * 1024 * 1024;

const TAILOR_VOCAB = [
  'chest', 'waist', 'kamar', 'hip', 'shoulder', 'teera', 'sleeve', 'bazu', 'aasteen', 'length', 'lambai', 'gala', 'neck', 'mohri',
  'armhole', 'mudda', 'jangh', 'kalai', 'suit', 'salwar', 'kurta', 'kurti', 'blouse', 'lehenga', 'sherwani', 'churidar', 'palazzo',
  'anarkali', 'astar', 'lining', 'fall pico', 'piping', 'georgette', 'chiffon', 'chanderi', 'banarasi', 'khadi', 'saadhe', 'sava', 'paune',
  'tarikh', 'parson', 'advance', 'Silai Saathi', 'darzi', 'naap'
];

function loadDotEnv(file) {
  try {
    fs.readFileSync(file, 'utf8').split(/\r?\n/).forEach((line) => {
      const m = /^\s*([A-Z0-9_]+)\s*=\s*(.*)\s*$/.exec(line);
      if (m && process.env[m[1]] === undefined) process.env[m[1]] = m[2].replace(/^['"]|['"]$/g, '');
    });
  } catch (e) { /* .env is optional */ }
}

// ---------------------------------------------------------------- storage --
function iso(d) { return d.toISOString().slice(0, 10); }
function daysFromNow(n) { const d = new Date(); d.setDate(d.getDate() + n); return iso(d); }

function seedOrders() {
  const created = (n) => { const d = new Date(); d.setDate(d.getDate() - n); return d.toISOString(); };
  const m = (o) => Object.fromEntries(Object.entries(o).map(([k, v]) => [k, { value: v, unit: 'inch' }]));
  return [
    { id: 1, customer: 'Amit', phone: '9876543210', garment: 'Shirt', color: 'White', fabric: 'Cotton', measurements: m({ chest: 40, shoulder: 18, sleeve: 24, length: 30, neck: 15.5 }), notes: ['Full sleeves', 'Pocket'], delivery: daysFromNow(1), status: 'stitching', price: 800, advance: 200, createdAt: created(6) },
    { id: 2, customer: 'Meena', phone: '9123456780', garment: 'Blouse', color: 'Maroon', fabric: 'Silk', measurements: m({ chest: 34, waist: 28, shoulder: 14, sleeve: 10, length: 15 }), notes: ['Boat neck', 'Lining (astar)'], delivery: daysFromNow(1), status: 'ready', price: 650, advance: 300, createdAt: created(5) },
    { id: 3, customer: 'Sharma ji', phone: '9988776655', garment: 'Kurta', color: 'Cream', fabric: 'Khadi', measurements: m({ chest: 42, shoulder: 19, sleeve: 25, length: 40 }), notes: ['Chinese collar neck'], delivery: daysFromNow(3), status: 'cutting', price: 900, advance: 500, createdAt: created(4) },
    { id: 4, customer: 'Priya Sharma', phone: '9811122233', garment: 'Kurti', color: 'Yellow', fabric: 'Rayon', measurements: m({ chest: 36, waist: 32, hip: 40, length: 38, sleeve: 16 }), notes: ['Side slit'], delivery: daysFromNow(0), status: 'stitching', price: 550, advance: 0, createdAt: created(3) },
    { id: 5, customer: 'Priya Verma', phone: '9822233344', garment: 'Salwar suit', color: 'Pink', fabric: 'Cotton', measurements: m({ chest: 38, waist: 34, hip: 42, length: 42, bottom: 7 }), notes: ['Round neck'], delivery: daysFromNow(5), status: 'received', price: 1200, advance: 400, createdAt: created(2) },
    { id: 6, customer: 'Kavita', phone: '', garment: 'Lehenga', color: 'Red', fabric: 'Georgette', measurements: m({ waist: 30, length: 41 }), notes: ['Lace / gota'], delivery: daysFromNow(-1), status: 'stitching', price: 2500, advance: 1000, createdAt: created(10) }
  ];
}

let db = { nextId: 1, orders: [] };
function loadDb() {
  try {
    db = JSON.parse(fs.readFileSync(DB_FILE, 'utf8'));
    if (!Array.isArray(db.orders)) throw new Error('bad db');
  } catch (e) {
    const orders = SEED_DEMO ? seedOrders() : [];
    db = { nextId: orders.length + 1, orders };
    saveDb();
  }
}
function saveDb() {
  fs.mkdirSync(DATA_DIR, { recursive: true });
  const tmp = DB_FILE + '.tmp';
  fs.writeFileSync(tmp, JSON.stringify(db, null, 2));
  fs.renameSync(tmp, DB_FILE);
}

const ALLOWED = ['customer', 'phone', 'garment', 'color', 'fabric', 'measurements', 'notes', 'delivery', 'status', 'price', 'advance',
  'readyAt', 'deliveredAt', 'cuttingAt', 'stitchingAt', 'clientId'];
const STATUSES = ['received', 'cutting', 'stitching', 'ready', 'delivered'];
function clean(input) {
  const o = {};
  ALLOWED.forEach((k) => { if (input[k] !== undefined) o[k] = input[k]; });
  if (o.status && STATUSES.indexOf(o.status) < 0) delete o.status;
  ['price', 'advance'].forEach((k) => { if (o[k] !== undefined && o[k] !== null) o[k] = Number(o[k]) || 0; });
  if (o.customer) o.customer = String(o.customer).slice(0, 80);
  return o;
}

// ------------------------------------------------------------------ http --
const MIME = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.css': 'text/css; charset=utf-8',
  '.svg': 'image/svg+xml', '.png': 'image/png', '.json': 'application/json', '.webmanifest': 'application/manifest+json', '.ico': 'image/x-icon' };

function send(res, code, body, type) {
  const data = typeof body === 'string' || Buffer.isBuffer(body) ? body : JSON.stringify(body);
  res.writeHead(code, { 'Content-Type': type || 'application/json; charset=utf-8', 'Cache-Control': 'no-store' });
  res.end(data);
}

function readBody(req) {
  return new Promise((resolve, reject) => {
    let size = 0; const chunks = [];
    req.on('data', (c) => { size += c.length; if (size > MAX_BODY) { reject(Object.assign(new Error('Payload too large'), { code: 413 })); req.destroy(); } else chunks.push(c); });
    req.on('end', () => { try { resolve(chunks.length ? JSON.parse(Buffer.concat(chunks).toString('utf8')) : {}); } catch (e) { reject(Object.assign(new Error('Invalid JSON'), { code: 400 })); } });
    req.on('error', reject);
  });
}

async function wisprTranscribe(body) {
  if (!WISPR_API_KEY) return { status: 503, body: { error: 'WISPR_API_KEY not set', hint: 'Add WISPR_API_KEY to .env to use the Wispr Flow API. The app falls back to browser speech recognition.' } };
  if (!body.audio || typeof body.audio !== 'string') return { status: 400, body: { error: 'audio (base64 16 kHz WAV) is required' } };
  const names = Array.from(new Set(db.orders.map((o) => o.customer).filter(Boolean))).slice(0, 200);
  const dictionary = TAILOR_VOCAB.concat(names);
  const payload = {
    audio: body.audio,
    language: Array.isArray(body.language) && body.language.length ? body.language : ['hi', 'en'],
    context: { app: { type: 'other' }, dictionary_context: dictionary },
    properties: { app_type: 'other', dictionary }
  };
  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), 20000);
  try {
    const r = await fetch(WISPR_API_URL, { method: 'POST', signal: ctrl.signal, headers: { Authorization: 'Bearer ' + WISPR_API_KEY, 'Content-Type': 'application/json' }, body: JSON.stringify(payload) });
    const text = await r.text();
    let json; try { json = JSON.parse(text); } catch (e) { json = { raw: text }; }
    if (!r.ok) return { status: r.status === 401 ? 401 : 502, body: { error: 'Wispr Flow API error ' + r.status, detail: json.detail || json.raw || json } };
    return { status: 200, body: { text: json.text || '', detectedLanguage: json.detected_language || null, ms: json.total_time || null, engine: 'wispr-api' } };
  } catch (e) {
    return { status: 504, body: { error: e.name === 'AbortError' ? 'Wispr Flow API timed out' : 'Could not reach Wispr Flow API', detail: String(e.message || e) } };
  } finally { clearTimeout(timer); }
}

async function api(req, res, url) {
  const p = url.pathname;
  if (p === '/api/health') return send(res, 200, { ok: true });
  if (p === '/api/config' && req.method === 'GET') return send(res, 200, { wisprApi: !!WISPR_API_KEY, shopName: SHOP_NAME, version: '1.0.0' });
  if (p === '/api/orders' && req.method === 'GET') return send(res, 200, db.orders);
  if (p === '/api/orders' && req.method === 'POST') {
    const body = clean(await readBody(req));
    if (!body.customer || !body.garment) return send(res, 400, { error: 'customer and garment are required' });
    if (body.clientId) { const dup = db.orders.find((o) => o.clientId === body.clientId); if (dup) return send(res, 200, dup); }
    const order = Object.assign({ status: 'received', measurements: {}, notes: [], advance: 0 }, body, { id: db.nextId++, createdAt: new Date().toISOString() });
    db.orders.push(order); saveDb();
    return send(res, 201, order);
  }
  let m = /^\/api\/orders\/(\d+)$/.exec(p);
  if (m && req.method === 'PATCH') {
    const o = db.orders.find((x) => x.id === Number(m[1]));
    if (!o) return send(res, 404, { error: 'order not found' });
    Object.assign(o, clean(await readBody(req)), { updatedAt: new Date().toISOString() }); saveDb();
    return send(res, 200, o);
  }
  if (m && req.method === 'DELETE') {
    const i = db.orders.findIndex((x) => x.id === Number(m[1]));
    if (i < 0) return send(res, 404, { error: 'order not found' });
    db.orders.splice(i, 1); saveDb();
    return send(res, 200, { ok: true });
  }
  if (p === '/api/reset-demo' && req.method === 'POST') {
    const orders = seedOrders(); db = { nextId: orders.length + 1, orders }; saveDb();
    return send(res, 200, { ok: true, count: orders.length });
  }
  if (p === '/api/wispr/transcribe' && req.method === 'POST') {
    const r = await wisprTranscribe(await readBody(req));
    return send(res, r.status, r.body);
  }
  return send(res, 404, { error: 'not found' });
}

function serveStatic(req, res, url) {
  let rel = decodeURIComponent(url.pathname);
  if (rel === '/') rel = '/index.html';
  const file = path.normalize(path.join(PUBLIC_DIR, rel));
  if (!file.startsWith(PUBLIC_DIR)) return send(res, 403, 'Forbidden', 'text/plain');
  fs.readFile(file, (err, buf) => {
    if (err) {
      // Single-page app: unknown paths show the app.
      return fs.readFile(path.join(PUBLIC_DIR, 'index.html'), (e2, html) => (e2 ? send(res, 404, 'Not found', 'text/plain') : send(res, 200, html, MIME['.html'])));
    }
    send(res, 200, buf, MIME[path.extname(file)] || 'application/octet-stream');
  });
}

const server = http.createServer(async (req, res) => {
  const url = new URL(req.url, 'http://localhost');
  try {
    if (url.pathname.startsWith('/api/')) return await api(req, res, url);
    return serveStatic(req, res, url);
  } catch (e) {
    send(res, e.code && Number.isInteger(e.code) ? e.code : 500, { error: e.message || 'server error' });
  }
});

if (require.main === module) {
  loadDb();
  server.listen(PORT, '0.0.0.0', () => {
    console.log('Silai Saathi running on http://localhost:' + PORT);
    console.log(WISPR_API_KEY ? 'Wispr Flow API: key set, mic audio goes to Wispr.' : 'Wispr Flow API: key not set (optional). Using Wispr Flow app dictation + browser speech.');
  });
}

module.exports = { server, loadDb, seedOrders, clean };
