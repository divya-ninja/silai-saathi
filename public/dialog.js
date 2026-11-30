/*
 * Silai Saathi — conversation engine.
 * Keeps the state of one conversation (new order → missing fields → read-back →
 * corrections → save, plus lookups and status updates) and decides what to say.
 * The store is injected so the same logic runs in the browser and in tests.
 */
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory(require('./parser.js'));
  else root.SilaiDialog = factory(root.SilaiParser);
})(typeof self !== 'undefined' ? self : this, function (P) {
  'use strict';

  const REQUIRED = ['customer', 'garment', 'delivery'];
  const STATUS_HI = { received: 'order mil gaya hai', cutting: 'cutting ho rahi hai', stitching: 'silai chal rahi hai', ready: 'ready hai', delivered: 'deliver ho chuka hai' };
  const STATUS_EN = { received: 'order received', cutting: 'in cutting', stitching: 'being stitched', ready: 'ready for pickup', delivered: 'already delivered' };
  const lbl = (k) => P.fieldLabel(k, 'en');
  const item = (o) => o.customer + ' ' + P.particle(o.garment) + ' ' + String(o.garment || 'order').toLowerCase();
  const itemEn = (o) => o.customer + "'s " + String(o.garment || 'order').toLowerCase();
  const rs = (n) => '₹' + n;

  const T = {
    hi: {
      ask: { customer: 'Customer ka naam kya hai?', garment: 'Kya banana hai? Jaise suit, kurta, blouse.', delivery: 'Delivery kab tak chahiye?' },
      reaskDate: 'Date samajh nahi aayi. Jaise boliye: Friday, kal, parson, ya 5 tarikh.',
      reaskGarment: 'Kapda samajh nahi aaya. Suit, kurta, blouse, shirt — kya banana hai?',
      confirmQ: 'Sahi hai?',
      changed: (parts) => parts.join(', ') + ' kar diya. Ab sahi hai?',
      copied: (name) => name + ' ke pichle naap le liye. ',
      saved: (o, t) => 'Order save ho gaya. Order number ' + o.id + '. ' + item(o) + ' ' + P.formatDateHi(o.delivery, t) + ' ko dena hai.',
      savedOffline: 'Internet nahi hai, order phone mein rakh liya. Net aate hi save ho jayega.',
      whatChange: 'Kya badalna hai? Jaise: "waist 31" ya "delivery Saturday".',
      stillConfirm: 'Pehle yeh order poora karte hain. Haan boliye to save karun, ya batayein kya badalna hai.',
      undone: 'Pehle wala wapas kar diya. ',
      nothingToUndo: 'Badalne ke liye kuch nahi hai. ',
      notClear: 'Awaaz saaf nahi aayi, phir se boliye.',
      cancelled: 'Theek hai, order rok diya. Draft rakh liya hai. "Draft wapas lao" bolkar jaari rakh sakte hain.',
      okLeft: 'Theek hai, chhod diya.',
      noDraft: 'Koi adhoora order nahi hai.',
      unknown: 'Samajh nahi aaya. Aise boliye: "Riya ka blue suit, chest 36, waist 30, Friday tak."',
      help: 'Aap naya order bol sakte hain, jaise "Riya ka blue suit, chest 36, waist 30, Friday tak". Ya poochiye: "Kal ki deliveries batao", "Riya ke naap kya the", "Riya ka suit ready hai".',
      range: (k, v, s) => (s !== null ? lbl(k) + ' ' + v + ' hai ya ' + s + '?' : lbl(k) + ' ' + v + ' thoda alag lag raha hai. Sahi number boliye.'),
      askName: 'Kis customer ka? Naam boliye.',
      noCustomer: (n) => n + ' naam ka koi customer nahi mila.',
      which: (c) => c.slice(0, -1).join(', ') + ' ya ' + c[c.length - 1] + '?',
      noOrder: (n) => n + ' ka koi khula order nahi mila.',
      noMeas: (n) => n + ' ke naap abhi save nahi hain.',
      meas: (o) => o.customer + ' ke ' + String(o.garment).toLowerCase() + ' ke naap: ' + P.measurementText(o.measurements, 'en') + '.',
      status: (o, t) => item(o) + ' ' + P.formatDateHi(o.delivery, t) + ' ko dena hai. Abhi ' + STATUS_HI[o.status] + '.',
      marked: (o, s) => item(o) + ' ' + ({ delivered: 'deliver', stitching: 'silai mein', cutting: 'cutting mein' }[s] || s) + ' mark kar diya.',
      askWa: ' Customer ko WhatsApp message bhejoon?',
      waOpen: 'WhatsApp khol raha hoon.',
      ok: 'Theek hai.',
      balance: (b) => ' Baaki ' + rs(b) + ' lena hai.',
      paid: (o, a) => o.customer + ' ka ' + rs(a) + ' advance likh liya. Kul advance ' + rs(o.advance) + '.',
      deliveries: (word, list, late) => {
        let s = list.length ? word + ' ' + list.length + ' delivery ' + (list.length === 1 ? 'hai: ' : 'hain: ') + list.map(item).join(', ') + '.' : word + ' koi delivery nahi hai.';
        if (late.length) s += ' Aur ' + late.length + ' order late ' + (late.length === 1 ? 'hai: ' : 'hain: ') + late.map(item).join(', ') + '.';
        return s;
      },
      dayWord: (iso, t) => { const d = P.formatDateHi(iso, t); return d.startsWith('aaj') ? 'Aaj' : d.startsWith('kal') ? 'Kal' : d.split(',')[0] + ' ko'; },
      wa: (o, shop) => 'Namaste ' + o.customer + ' ji, aapka ' + String(o.garment).toLowerCase() + ' taiyar hai. Kripya ' + shop + ' se le jaayein.' + (o.price ? ' Baaki: ' + rs(Math.max(0, o.price - (o.advance || 0))) + '.' : '')
    },
    en: {
      ask: { customer: "What is the customer's name?", garment: 'What should I make? For example suit, kurta, blouse.', delivery: 'When is the delivery?' },
      reaskDate: "I didn't get the date. Say Friday, tomorrow, or the 5th.",
      reaskGarment: "I didn't get the garment. Suit, kurta, blouse, shirt?",
      confirmQ: 'Is this correct?',
      changed: (parts) => 'Changed ' + parts.join(', ') + '. Is it correct now?',
      copied: (name) => "Used " + name + "'s previous measurements. ",
      saved: (o, t) => 'Order saved. Order number ' + o.id + '. ' + itemEn(o) + ' is due ' + P.formatDate(o.delivery, t) + '.',
      savedOffline: "No internet, so I kept the order on this phone. It will sync when you're back online.",
      whatChange: 'What should I change? For example "waist 31" or "delivery Saturday".',
      stillConfirm: "Let's finish this order first. Say yes to save, or tell me what to change.",
      undone: 'Restored the previous value. ',
      nothingToUndo: 'Nothing to undo. ',
      notClear: "I couldn't hear that clearly. Please say it again.",
      cancelled: 'Okay, order paused. I kept the draft. Say "resume draft" to continue.',
      okLeft: 'Okay, left it.',
      noDraft: 'There is no unfinished order.',
      unknown: 'Sorry, I did not get that. Try: "Riya\'s blue suit, chest 36, waist 30, by Friday."',
      help: 'Say a new order like "Riya\'s blue suit, chest 36, waist 30, by Friday". Or ask: "deliveries tomorrow", "measurements of Riya", "Riya\'s suit is ready".',
      range: (k, v, s) => (s !== null ? 'Is ' + lbl(k).toLowerCase() + ' ' + v + ' or ' + s + '?' : lbl(k) + ' ' + v + ' looks unusual. Please say the right number.'),
      askName: 'Which customer? Please say the name.',
      noCustomer: (n) => 'No customer called ' + n + '.',
      which: (c) => c.slice(0, -1).join(', ') + ' or ' + c[c.length - 1] + '?',
      noOrder: (n) => 'No open order for ' + n + '.',
      noMeas: (n) => 'No measurements saved for ' + n + ' yet.',
      meas: (o) => itemEn(o) + ' measurements: ' + P.measurementText(o.measurements, 'en') + '.',
      status: (o, t) => itemEn(o) + ' is due ' + P.formatDate(o.delivery, t) + '. Status: ' + STATUS_EN[o.status] + '.',
      marked: (o, s) => 'Marked ' + itemEn(o) + ' as ' + s + '.',
      askWa: ' Shall I send the customer a WhatsApp message?',
      waOpen: 'Opening WhatsApp.',
      ok: 'Okay.',
      balance: (b) => ' Balance due ' + rs(b) + '.',
      paid: (o, a) => 'Noted ' + rs(a) + ' advance from ' + o.customer + '. Total advance ' + rs(o.advance) + '.',
      deliveries: (word, list, late) => {
        let s = list.length ? list.length + ' deliver' + (list.length === 1 ? 'y ' : 'ies ') + word + ': ' + list.map(itemEn).join(', ') + '.' : 'No deliveries ' + word + '.';
        if (late.length) s += ' And ' + late.length + ' late: ' + late.map(itemEn).join(', ') + '.';
        return s;
      },
      dayWord: (iso, t) => { const d = P.formatDate(iso, t); return d.startsWith('today') ? 'today' : d.startsWith('tomorrow') ? 'tomorrow' : 'on ' + d.split(',')[0]; },
      wa: (o, shop) => 'Hello ' + o.customer + ', your ' + String(o.garment).toLowerCase() + ' is ready. Please collect it from ' + shop + '.' + (o.price ? ' Balance: ' + rs(Math.max(0, o.price - (o.advance || 0))) + '.' : '')
    }
  };

  function clone(x) { return x == null ? x : JSON.parse(JSON.stringify(x)); }

  function readback(d, lang, today) {
    const parts = [];
    parts.push([d.customer, [d.color, d.fabric, d.garment].filter(Boolean).join(' ').toLowerCase()].filter(Boolean).join(', ') + '.');
    const m = P.measurementText(d.measurements, 'en');
    if (m) parts.push(m + (lang === 'hi' ? ' inch.' : ' inches.'));
    if (d.notes && d.notes.length) parts.push(d.notes.join(', ') + '.');
    if (d.delivery) parts.push('Delivery ' + (lang === 'hi' ? P.formatDateHi(d.delivery, today) : P.formatDate(d.delivery, today)) + '.');
    if (d.price) parts.push('Total ' + rs(d.price) + '.');
    if (d.advance) parts.push('Advance ' + rs(d.advance) + '.');
    parts.push(T[lang].confirmQ);
    return parts.join(' ');
  }

  function nameKey(n) { return String(n || '').toLowerCase().replace(/\bji\b/g, '').replace(/\s+/g, ' ').trim(); }

  function matchCustomers(name, orders) {
    const want = nameKey(name).split(' ').filter(Boolean);
    if (!want.length) return [];
    const names = Array.from(new Set(orders.map((o) => o.customer).filter(Boolean)));
    const exact = names.filter((n) => nameKey(n) === want.join(' '));
    if (exact.length === 1 && want.length > 1) return exact;
    const hits = names.filter((n) => { const have = nameKey(n).split(' '); return want.every((w) => have.some((h) => h === w || (w.length >= 4 && h.startsWith(w)))); });
    // "Riya" should still find exactly "Riya" when "Riya Sharma" also exists only if the speaker gave just one word and an exact match exists.
    if (hits.length > 1 && exact.length === 1 && hits.length === exact.length) return exact;
    return hits;
  }

  function createAgent(opts) {
    const store = opts.store;
    const now = opts.now || (() => new Date());
    const shop = opts.shopName || 'dukaan';
    const st = { mode: 'idle', draft: null, prev: null, asking: null, pending: null, savedDraft: null, lang: 'hi', rangeOk: {}, copiedFrom: null };
    const today = () => P.startOfDay(now());
    const t = () => T[st.lang];

    function reply(say, extra) {
      return Object.assign({ say, lang: st.lang, mode: st.mode, draft: clone(st.draft), changed: [] }, extra || {});
    }

    function applyPatch(o) {
      const d = st.draft;
      const changed = [];
      if (o.measurements) {
        d.measurements = d.measurements || {};
        Object.keys(o.measurements).forEach((k) => {
          const old = d.measurements[k];
          if (!old || old.value !== o.measurements[k].value || old.unit !== o.measurements[k].unit) { d.measurements[k] = o.measurements[k]; changed.push({ key: 'm.' + k, text: lbl(k) + ' ' + o.measurements[k].value }); }
        });
      }
      if (o.notes) {
        d.notes = d.notes || [];
        o.notes.forEach((n) => { if (d.notes.indexOf(n) < 0) { d.notes.push(n); changed.push({ key: 'notes', text: n }); } });
      }
      ['customer', 'garment', 'color', 'fabric', 'delivery', 'advance', 'price', 'phone'].forEach((k) => {
        if (o[k] !== undefined && o[k] !== d[k]) {
          d[k] = o[k];
          const v = k === 'delivery' ? (st.lang === 'hi' ? P.formatDateHi(o[k], today()) : P.formatDate(o[k], today())) : (k === 'advance' || k === 'price') ? rs(o[k]) : o[k];
          const name = { customer: st.lang === 'hi' ? 'Naam' : 'name', garment: '', color: st.lang === 'hi' ? 'Rang' : 'colour', fabric: 'Fabric', delivery: 'Delivery', advance: 'Advance', price: 'Total', phone: 'Phone' }[k];
          changed.push({ key: k, text: (name ? name + ' ' : '') + v });
        }
      });
      return changed;
    }

    async function next(prefix, changed) {
      prefix = prefix || '';
      changed = changed || [];
      const d = st.draft;
      // 1. unrealistic measurements
      const keys = Object.keys(d.measurements || {});
      for (const k of keys) {
        const issue = P.rangeIssue(k, d.measurements[k]);
        if (issue && !st.rangeOk[k + ':' + issue.value]) {
          st.mode = 'range'; st.asking = issue;
          return reply(prefix + t().range(k, issue.value, issue.suggestion), { changed, ask: 'range' });
        }
      }
      // 2. missing required fields, one at a time
      for (const f of REQUIRED) {
        if (!d[f]) { st.mode = 'collect'; st.asking = f; return reply(prefix + t().ask[f], { changed, ask: f }); }
      }
      // 3. read back
      st.mode = 'confirm'; st.asking = null;
      const say = changed.length && prefix === '' && st.readOnce ? t().changed(changed.map((c) => c.text)) : prefix + readback(d, st.lang, today());
      st.readOnce = true;
      return reply(say, { changed, ask: 'confirm' });
    }

    async function startDraft(o) {
      st.draft = { customer: null, garment: null, color: null, fabric: null, measurements: {}, notes: [], delivery: null, advance: 0, price: null, phone: null };
      st.prev = null; st.rangeOk = {}; st.readOnce = false;
      const changed = applyPatch(o);
      let prefix = '';
      if (o.customer && !o.measurements) {
        const orders = await store.list();
        const hits = matchCustomers(o.customer, orders);
        if (hits.length === 1) {
          const past = orders.filter((x) => x.customer === hits[0] && x.measurements && Object.keys(x.measurements).length)
            .sort((a, b) => String(b.createdAt).localeCompare(String(a.createdAt)));
          const same = past.find((x) => x.garment === o.garment) || past[0];
          if (same) { st.draft.measurements = clone(same.measurements); st.draft.customer = hits[0]; if (!st.draft.phone && same.phone) st.draft.phone = same.phone; prefix = t().copied(hits[0]); }
        }
      }
      return next(prefix, changed);
    }

    async function save() {
      const d = st.draft;
      const order = Object.assign({}, clone(d), { status: 'received' });
      st.mode = 'idle'; st.draft = null; st.asking = null; st.savedDraft = null;
      const saved = await store.create(order);
      if (saved && saved.offline) return reply(t().savedOffline, { action: { type: 'saved', order: saved } });
      return reply(t().saved(saved, today()), { action: { type: 'saved', order: saved } });
    }

    async function handleConfirm(c) {
      if (P.isUndo(c.norm)) {
        if (!st.prev) return reply(t().nothingToUndo + readback(st.draft, st.lang, today()));
        st.draft = st.prev; st.prev = null;
        return next(t().undone);
      }
      const o = Object.assign({}, c.order);
      if (o.customer && (o.customer === st.draft.customer)) delete o.customer;
      const before = clone(st.draft);
      const changed = applyPatch(o);
      if (changed.length) { st.prev = before; return next('', changed); }
      if (P.isYes(c.norm) || c.intent === 'yes') return save();
      if (P.isNo(c.norm) || c.intent === 'no') return reply(t().whatChange, { ask: 'confirm' });
      return reply(t().stillConfirm, { ask: 'confirm' });
    }

    async function handleCollect(c) {
      const f = st.asking;
      const o = Object.assign({}, c.order);
      if (f === 'customer' && !o.customer) { const n = P.bareName(c.norm); if (n) o.customer = n; }
      if (f === 'delivery' && !o.delivery) {
        applyPatch(o);
        return reply(t().reaskDate, { ask: 'delivery' });
      }
      if (f === 'garment' && !o.garment) {
        applyPatch(o);
        return reply(t().reaskGarment, { ask: 'garment' });
      }
      const changed = applyPatch(o);
      return next('', changed.length && st.readOnce ? changed : []);
    }

    async function handleRange(c) {
      const a = st.asking;
      const nums = (c.norm.match(/\d+(?:\.\d+)?/g) || []).map(Number);
      let v = null;
      if (c.order.measurements && c.order.measurements[a.key]) v = c.order.measurements[a.key].value;
      else if (nums.length) v = nums[0];
      else if (P.isYes(c.norm) && a.suggestion !== null) v = a.suggestion;
      if (v === null) return reply(t().range(a.key, a.value, a.suggestion), { ask: 'range' });
      st.draft.measurements[a.key] = { value: v, unit: st.draft.measurements[a.key].unit };
      st.rangeOk[a.key + ':' + v] = true;
      return next('', st.readOnce ? [{ key: 'm.' + a.key, text: lbl(a.key) + ' ' + v }] : []);
    }

    async function resolveAndRun(intent, c, name) {
      const orders = await store.list();
      const hits = matchCustomers(name, orders);
      if (!hits.length) { st.mode = 'idle'; return reply(t().noCustomer(name)); }
      if (hits.length > 1) { st.mode = 'disambiguate'; st.pending = { intent, c, candidates: hits }; return reply(t().which(hits), { ask: 'which' }); }
      st.mode = 'idle'; st.pending = null;
      return runCustomerAction(intent, c, hits[0], orders);
    }

    async function runCustomerAction(intent, c, customer, orders) {
      let mine = orders.filter((o) => o.customer === customer).sort((a, b) => String(b.createdAt).localeCompare(String(a.createdAt)));
      if (c.order.garment && mine.some((o) => o.garment === c.order.garment)) mine = mine.filter((o) => o.garment === c.order.garment);
      const open = mine.filter((o) => o.status !== 'delivered');
      if (intent === 'measurements') {
        const o = mine.find((x) => x.measurements && Object.keys(x.measurements).length);
        return o ? reply(t().meas(o), { action: { type: 'show_order', id: o.id } }) : reply(t().noMeas(customer));
      }
      if (intent === 'status') {
        const o = open[0] || mine[0];
        return o ? reply(t().status(o, today()), { action: { type: 'show_order', id: o.id } }) : reply(t().noOrder(customer));
      }
      if (intent === 'payment') {
        const o = open[0] || mine[0];
        if (!o) return reply(t().noOrder(customer));
        const amt = c.order.advance;
        const upd = await store.update(o.id, { advance: (o.advance || 0) + amt });
        let s = t().paid(upd, amt);
        if (upd.price) s += t().balance(Math.max(0, upd.price - upd.advance));
        return reply(s, { action: { type: 'updated', order: upd } });
      }
      const target = intent === 'mark_delivered' ? open[0] : open.filter((o) => o.status !== 'ready')[0] || open[0];
      if (!target) return reply(t().noOrder(customer));
      const status = { mark_ready: 'ready', mark_delivered: 'delivered', mark_cutting: 'cutting', mark_stitching: 'stitching' }[intent];
      const upd = await store.update(target.id, { status, [status + 'At']: new Date(now()).toISOString() });
      let s = t().marked(upd, status);
      if (status === 'ready') {
        st.mode = 'whatsapp'; st.pending = { order: upd };
        return reply(s + t().askWa, { ask: 'whatsapp', action: { type: 'updated', order: upd } });
      }
      if (status === 'delivered' && upd.price && upd.price > (upd.advance || 0)) s += t().balance(upd.price - (upd.advance || 0));
      return reply(s, { action: { type: 'updated', order: upd } });
    }

    async function handleDisambig(c) {
      const p = st.pending;
      const norm = c.norm;
      let idx = -1;
      if (/(^|\s)(pehla|pehli|pehle|first|1|ek)(\s|$)/.test(norm)) idx = 0;
      else if (/(^|\s)(doosra|dusra|doosri|dusri|second|2)(\s|$)/.test(norm)) idx = 1;
      else if (/(^|\s)(teesra|tisra|third|3)(\s|$)/.test(norm)) idx = 2;
      if (idx < 0) {
        const scored = p.candidates.map((n, i) => ({ i, s: nameKey(n).split(' ').filter((w) => new RegExp('(^|\\s)' + w + '(\\s|$)').test(norm)).length }));
        scored.sort((a, b) => b.s - a.s);
        if (scored[0].s > 0 && (scored.length < 2 || scored[0].s > scored[1].s)) idx = scored[0].i;
      }
      if (idx < 0 || idx >= p.candidates.length) return reply(t().which(p.candidates), { ask: 'which' });
      st.mode = 'idle'; st.pending = null;
      return runCustomerAction(p.intent, p.c, p.candidates[idx], await store.list());
    }

    async function handleIdle(c) {
      const i = c.intent;
      if (i === 'new_order') return startDraft(c.order);
      if (i === 'help') return reply(t().help);
      if (i === 'resume_draft') {
        if (!st.savedDraft) return reply(t().noDraft);
        st.draft = st.savedDraft; st.savedDraft = null; st.readOnce = false;
        return next();
      }
      if (i === 'deliveries') {
        const date = c.order.delivery || P.toISO(today());
        const orders = await store.list();
        const list = orders.filter((o) => o.delivery === date && o.status !== 'delivered');
        const late = date === P.toISO(today()) ? orders.filter((o) => o.delivery < date && o.status !== 'delivered') : [];
        return reply(t().deliveries(t().dayWord(date, today()), list, late), { action: { type: 'show_deliveries', date } });
      }
      if (['measurements', 'status', 'mark_ready', 'mark_delivered', 'mark_cutting', 'mark_stitching', 'payment'].indexOf(i) >= 0) {
        if (!c.order.customer) { st.mode = 'needname'; st.pending = { intent: i, c }; return reply(t().askName, { ask: 'name' }); }
        return resolveAndRun(i, c, c.order.customer);
      }
      if (i === 'yes' || i === 'no') return reply(t().ok);
      return reply(t().unknown);
    }

    async function handle(text, meta) {
      meta = meta || {};
      const c = P.classify(text, today());
      const words = c.norm.split(' ').filter((w) => w && w !== ',').length;
      if (words > 2 && c.intent !== 'yes' && c.intent !== 'no') st.lang = c.lang;
      else if (meta.lang) st.lang = meta.lang;
      if (c.intent === 'noise' || (typeof meta.confidence === 'number' && meta.confidence > 0 && meta.confidence < 0.4)) return reply(t().notClear, { ask: st.mode === 'idle' ? null : st.asking });
      if (c.intent === 'cancel' || (st.mode !== 'idle' && P.isCancel(c.norm))) {
        if (st.draft) { st.savedDraft = st.draft; st.draft = null; st.mode = 'idle'; st.asking = null; return reply(t().cancelled, { action: { type: 'draft_paused' } }); }
        st.mode = 'idle'; st.pending = null; return reply(t().okLeft);
      }
      switch (st.mode) {
        case 'confirm': return handleConfirm(c);
        case 'collect': return handleCollect(c);
        case 'range': return handleRange(c);
        case 'disambiguate': return handleDisambig(c);
        case 'needname': {
          const name = c.order.customer || P.bareName(c.norm);
          const p = st.pending;
          if (!name) return reply(t().askName, { ask: 'name' });
          return resolveAndRun(p.intent, p.c, name);
        }
        case 'whatsapp': {
          const p = st.pending; st.pending = null; st.mode = 'idle';
          if (P.isYes(c.norm) || c.intent === 'yes' || /(bhejo|bhej do|send)/.test(c.norm)) {
            const o = p.order;
            const msg = T[st.lang].wa(o, shop);
            const url = 'https://wa.me/' + (o.phone ? '91' + o.phone : '') + '?text=' + encodeURIComponent(msg);
            return reply(t().waOpen, { action: { type: 'whatsapp', url, message: msg } });
          }
          if (P.isNo(c.norm) || c.intent === 'no') return reply(t().ok);
          return handleIdle(c);
        }
        default: return handleIdle(c);
      }
    }

    // Tap fallback: edits from the order card go through the same state.
    function editDraft(patch) {
      if (!st.draft) return null;
      st.prev = clone(st.draft);
      applyPatch(patch);
      return clone(st.draft);
    }
    async function confirmByTap() { if (st.draft) return save(); return null; }

    return { handle, editDraft, confirmByTap, state: () => clone(st), readback: () => (st.draft ? readback(st.draft, st.lang, today()) : '') };
  }

  return { createAgent, readback, matchCustomers, T };
});
