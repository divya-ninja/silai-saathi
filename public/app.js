/* Silai Saathi — browser app: voice input (Wispr Flow app, Wispr Flow API, browser speech), replies, order card, lists. */
(function () {
  'use strict';
  const P = window.SilaiParser;
  const $ = (s) => document.querySelector(s);
  const el = (tag, cls, text) => { const e = document.createElement(tag); if (cls) e.className = cls; if (text !== undefined) e.textContent = text; return e; };
  const ls = {
    get(k, d) { try { const v = localStorage.getItem(k); return v === null ? d : JSON.parse(v); } catch (e) { return d; } },
    set(k, v) { try { localStorage.setItem(k, JSON.stringify(v)); } catch (e) { /* storage may be blocked */ } }
  };

  const ui = {
    log: $('#log'), mic: $('#mic'), micHint: $('#micHint'), wave: $('#wave'), wispr: $('#wisprInput'), engineChip: $('#engineChip'),
    netChip: $('#netChip'), draftForm: $('#draftForm'), draftEmpty: $('#draftEmpty'), draftState: $('#draftState'), measGrid: $('#measGrid'),
    notesRow: $('#notesRow'), lists: $('#lists'), search: $('#search'), dialog: $('#orderDialog'), detail: $('#orderDetail'), toast: $('#toast')
  };
  const settings = Object.assign({ speak: true, handsFree: true, lang: 'en-IN', voice: '' }, ls.get('silai.settings', {}));
  let config = { wisprApi: false, shopName: 'dukaan' };
  let tab = 'due';
  let highlightId = null;

  // ------------------------------------------------------------- store --
  // Talks to the server; when offline it keeps orders and changes on the phone and syncs later.
  const store = {
    cache: ls.get('silai.cache', []),
    queue: ls.get('silai.queue', []),
    persist() { ls.set('silai.cache', this.cache); ls.set('silai.queue', this.queue); },
    async refresh() {
      await this.sync();
      try {
        const r = await fetch('/api/orders');
        if (!r.ok) throw new Error('HTTP ' + r.status);
        const server = await r.json();
        const local = this.cache.filter((o) => String(o.id).startsWith('L'));
        this.cache = server.concat(local);
        setOnline(true);
      } catch (e) { setOnline(false); }
      this.persist();
      renderLists();
      return this.cache;
    },
    async list() { return this.cache.map((o) => Object.assign({}, o)); },
    async create(order) {
      const clientId = 'c' + Date.now().toString(36) + Math.random().toString(36).slice(2, 6);
      const body = Object.assign({}, order, { clientId });
      try {
        const r = await fetch('/api/orders', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) });
        if (!r.ok) throw new Error('HTTP ' + r.status);
        const saved = await r.json();
        this.cache.push(saved); this.persist(); setOnline(true);
        return saved;
      } catch (e) {
        const local = Object.assign({}, body, { id: 'L' + (this.queue.length + 1) + '-' + Date.now().toString(36).slice(-3), createdAt: new Date().toISOString(), offline: true });
        this.cache.push(local); this.queue.push({ type: 'create', order: local }); this.persist(); setOnline(false);
        return local;
      }
    },
    async update(id, patch) {
      const o = this.cache.find((x) => x.id === id);
      if (o) Object.assign(o, patch);
      if (String(id).startsWith('L')) { const q = this.queue.find((x) => x.type === 'create' && x.order.id === id); if (q) Object.assign(q.order, patch); this.persist(); return Object.assign({}, o); }
      try {
        const r = await fetch('/api/orders/' + id, { method: 'PATCH', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(patch) });
        if (!r.ok) throw new Error('HTTP ' + r.status);
        const saved = await r.json();
        if (o) Object.assign(o, saved);
        setOnline(true);
      } catch (e) { this.queue.push({ type: 'update', id, patch }); setOnline(false); }
      this.persist();
      return Object.assign({}, o);
    },
    async sync() {
      if (!this.queue.length) return;
      const rest = [];
      for (const op of this.queue) {
        try {
          if (op.type === 'create') {
            const body = Object.assign({}, op.order); delete body.id; delete body.offline;
            const r = await fetch('/api/orders', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) });
            if (!r.ok) throw new Error();
            const saved = await r.json();
            this.cache = this.cache.filter((x) => x.id !== op.order.id).concat(saved);
          } else {
            const r = await fetch('/api/orders/' + op.id, { method: 'PATCH', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(op.patch) });
            if (!r.ok) throw new Error();
          }
        } catch (e) { rest.push(op); }
      }
      const synced = this.queue.length - rest.length;
      this.queue = rest; this.persist();
      if (synced) toast(synced + ' offline change' + (synced > 1 ? 's' : '') + ' synced.');
    }
  };

  let agent = null; // created in init() once the shop name is known

  // ---------------------------------------------------------- speaking --
  let voices = [];
  function loadVoices() {
    if (!('speechSynthesis' in window)) return;
    voices = speechSynthesis.getVoices();
    const sel = $('#optVoice');
    const keep = settings.voice;
    sel.innerHTML = '<option value="">Auto (Indian voice)</option>';
    voices.filter((v) => /-IN$|_IN$|hi/i.test(v.lang)).concat(voices.filter((v) => !/-IN$|_IN$|hi/i.test(v.lang) && /^en/i.test(v.lang)))
      .forEach((v) => { const o = el('option', '', v.name + ' (' + v.lang + ')'); o.value = v.name; sel.appendChild(o); });
    sel.value = keep;
  }
  function pickVoice(lang) {
    if (settings.voice) { const v = voices.find((x) => x.name === settings.voice); if (v) return v; }
    const by = (re) => voices.find((v) => re.test(v.lang.replace('_', '-')));
    // Replies are written in Roman Hinglish, which Indian-English voices read most naturally.
    return lang === 'hi' ? (by(/^en-IN$/i) || by(/^hi-IN$/i) || by(/^en/i)) : (by(/^en-IN$/i) || by(/^en/i));
  }
  function speak(text, lang) {
    return new Promise((resolve) => {
      if (!settings.speak || !('speechSynthesis' in window)) return resolve();
      try {
        speechSynthesis.cancel();
        const u = new SpeechSynthesisUtterance(text.replace(/₹/g, 'rupees ').replace(/\bji\b/g, 'jee'));
        const v = pickVoice(lang);
        if (v) { u.voice = v; u.lang = v.lang; } else u.lang = 'en-IN';
        u.rate = 0.98;
        let done = false;
        const finish = () => { if (!done) { done = true; resolve(); } };
        u.onend = finish; u.onerror = finish;
        setTimeout(finish, Math.min(20000, 1500 + text.length * 90));
        speechSynthesis.speak(u);
      } catch (e) { resolve(); }
    });
  }

  // ----------------------------------------------------------- listening --
  const SR = window.SpeechRecognition || window.webkitSpeechRecognition;
  let engine = 'none';
  let listening = false;
  let session = null;
  let recog = null;
  let busy = false;

  function chooseEngine() {
    engine = config.wisprApi ? 'wispr-api' : SR ? 'browser' : 'none';
    const label = { 'wispr-api': 'Mic: Wispr Flow API', browser: 'Mic: browser speech', none: 'Mic: use Wispr Flow box' }[engine];
    ui.engineChip.textContent = label;
    ui.engineChip.className = 'chip ' + (engine === 'wispr-api' ? 'ok' : engine === 'browser' ? '' : 'warn');
    const ws = $('#wisprStatus');
    ws.textContent = config.wisprApi
      ? 'Wispr Flow API key is set: the mic sends audio to Wispr Flow with tailoring words and customer names as context.'
      : 'Wispr Flow API key not set (optional). Use the Wispr Flow desktop/mobile app with the box at the bottom, or the mic (browser speech).';
    if (engine === 'none') { ui.mic.disabled = true; ui.micHint.textContent = 'Mic not supported here. Use Wispr Flow in the box.'; }
  }

  async function startListening() {
    if (listening || busy) return;
    if ('speechSynthesis' in window) speechSynthesis.cancel();
    listening = true;
    ui.mic.classList.add('listening');
    ui.micHint.textContent = 'Listening… speak now';
    try {
      if (engine === 'wispr-api') {
        session = new window.SilaiAudio.MicSession({ canvas: ui.wave, record: true, onAutoStop: () => stopListening() });
        await session.open();
      } else if (engine === 'browser') {
        try { session = new window.SilaiAudio.MicSession({ canvas: ui.wave, record: false }); await session.open(); } catch (e) { session = null; }
        startBrowserRecognition();
      }
    } catch (e) {
      listening = false;
      ui.mic.classList.remove('listening');
      ui.micHint.textContent = 'Mic blocked. Allow microphone access, or use Wispr Flow in the box.';
      toast('Microphone permission is needed for the mic button.');
    }
  }

  function startBrowserRecognition() {
    recog = new SR();
    recog.lang = settings.lang;
    recog.interimResults = true;
    recog.continuous = false;
    recog.maxAlternatives = 1;
    let finalText = '';
    let conf = null;
    let interim = null;
    recog.onresult = (e) => {
      let text = '';
      for (let i = e.resultIndex; i < e.results.length; i++) {
        const r = e.results[i];
        if (r.isFinal) { finalText += r[0].transcript + ' '; conf = r[0].confidence; } else text += r[0].transcript;
      }
      if (text) { if (!interim) { interim = el('div', 'bubble me interim'); ui.log.appendChild(interim); } interim.textContent = text; scrollLog(); }
    };
    recog.onerror = (e) => {
      if (e.error === 'no-speech') { finalText = ''; noSpeech(); }
      else if (e.error === 'not-allowed') toast('Microphone permission is needed.');
      else if (e.error === 'network') toast('Browser speech needs internet. Use Wispr Flow in the box.');
    };
    recog.onend = () => {
      if (interim) interim.remove();
      endListeningUI();
      const t = finalText.trim();
      if (t) handleText(t, { engine: 'browser speech', confidence: conf });
    };
    recog.start();
  }

  let noSpeechAt = 0;
  function noSpeech() {
    if (Date.now() - noSpeechAt < 4000) return;
    noSpeechAt = Date.now();
    handleText('', { engine: 'mic', silent: true });
  }

  function endListeningUI() {
    listening = false;
    ui.mic.classList.remove('listening');
    ui.micHint.textContent = 'Tap the mic and speak';
    if (session) { session.close(); }
  }

  async function stopListening() {
    if (!listening) return;
    if (engine === 'browser') { try { recog && recog.stop(); } catch (e) { endListeningUI(); } return; }
    const s = session;
    endListeningUI();
    if (!s) return;
    if (!s.hadSpeech || s.maxRms < window.SilaiAudio.SILENCE_RMS * 1.5) { noSpeech(); return; }
    const { base64, seconds } = s.wavBase64();
    if (seconds < 0.4) { noSpeech(); return; }
    setBusy(true, 'Wispr Flow is transcribing…');
    try {
      const r = await fetch('/api/wispr/transcribe', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ audio: base64, language: ['hi', 'en'] }) });
      const j = await r.json().catch(() => ({}));
      setBusy(false);
      if (r.status === 503) { config.wisprApi = false; chooseEngine(); toast('Wispr Flow API key not set. Switched to browser speech.'); return; }
      if (!r.ok) { toast((j.error || 'Wispr Flow API error') + '. Try again or use the Wispr Flow box.'); return; }
      handleText(j.text || '', { engine: 'Wispr Flow API' + (j.ms ? ' · ' + j.ms + ' ms' : '') });
    } catch (e) {
      setBusy(false);
      toast('Could not reach the server. Use Wispr Flow in the box; orders are kept on this phone.');
    }
  }

  function setBusy(b, msg) {
    busy = b;
    ui.mic.classList.toggle('busy', b);
    ui.micHint.textContent = b ? msg : 'Tap the mic and speak';
  }

  ui.mic.addEventListener('click', () => (listening ? stopListening() : startListening()));
  document.addEventListener('keydown', (e) => {
    if (e.code === 'Space' && !/INPUT|TEXTAREA|SELECT|BUTTON/.test(document.activeElement.tagName)) { e.preventDefault(); listening ? stopListening() : startListening(); }
  });

  // Wispr Flow app: it types the dictated words into this box. When typing stops, we process.
  let wisprTimer = null;
  function submitWisprBox() {
    clearTimeout(wisprTimer);
    const t = ui.wispr.value.trim();
    if (!t) return;
    ui.wispr.value = '';
    handleText(t, { engine: 'Wispr Flow' });
  }
  ui.wispr.addEventListener('input', () => { clearTimeout(wisprTimer); wisprTimer = setTimeout(submitWisprBox, 1300); });
  ui.wispr.addEventListener('paste', () => { clearTimeout(wisprTimer); wisprTimer = setTimeout(submitWisprBox, 500); });
  ui.wispr.addEventListener('keydown', (e) => { if (e.key === 'Enter' && !e.shiftKey) { e.preventDefault(); submitWisprBox(); } });

  // ------------------------------------------------------------- turn --
  let queue = Promise.resolve();
  function handleText(text, meta) { queue = queue.then(() => turn(text, meta)).catch((e) => { console.error(e); toast('Something went wrong: ' + e.message); }); return queue; }

  async function turn(text, meta) {
    if (!meta.silent) addBubble('me', text, meta.engine);
    const r = await agent.handle(text, meta);
    addBubble('bot', r.say, null, r.action);
    renderDraft(r);
    if (r.action) await onAction(r.action);
    await speak(r.say, r.lang);
    const fromWisprBox = meta.engine === 'Wispr Flow';
    if (settings.handsFree && r.ask && !fromWisprBox && engine !== 'none') setTimeout(startListening, 250);
    if (fromWisprBox) ui.wispr.focus();
  }

  async function onAction(a) {
    if (a.type === 'saved' || a.type === 'updated') { highlightId = a.order.id; renderLists(); setTimeout(() => { highlightId = null; renderLists(); }, 6000); }
    if (a.type === 'show_deliveries') { setTab('due'); }
    if (a.type === 'show_order') { highlightId = a.id; renderLists(); }
    if (a.type === 'whatsapp') { window.open(a.url, '_blank', 'noopener'); }
  }

  function addBubble(who, text, metaText, action) {
    const b = el('div', 'bubble ' + who);
    b.textContent = text || (who === 'me' ? '…' : '');
    if (action && action.type === 'whatsapp') { b.appendChild(document.createTextNode(' ')); const a = el('a', '', 'Open WhatsApp'); a.href = action.url; a.target = '_blank'; a.rel = 'noopener'; b.appendChild(a); }
    if (metaText) b.appendChild(el('span', 'meta', 'via ' + metaText));
    ui.log.appendChild(b);
    scrollLog();
  }
  function scrollLog() { ui.log.scrollTop = ui.log.scrollHeight; }

  // -------------------------------------------------------- order card --
  function renderDraft(r) {
    const d = r.draft;
    ui.draftForm.hidden = !d;
    ui.draftEmpty.hidden = !!d;
    const stateText = { confirm: 'Read back, waiting for "haan"', collect: 'Asking for missing detail', range: 'Checking a number' }[r.mode];
    ui.draftState.textContent = d ? stateText || 'Draft' : 'Waiting for an order';
    if (!d) return;
    const f = ui.draftForm.elements;
    f.customer.value = d.customer || '';
    f.phone.value = d.phone || '';
    f.garment.value = d.garment || '';
    f.colorFabric.value = [d.color, d.fabric].filter(Boolean).join(' ');
    f.delivery.value = d.delivery || '';
    f.advance.value = d.advance || '';
    const changed = new Set((r.changed || []).map((c) => c.key));
    ui.draftForm.querySelectorAll('[data-k]').forEach((lab) => {
      const k = lab.dataset.k;
      lab.classList.toggle('missing', ['customer', 'garment', 'delivery'].indexOf(k) >= 0 && !d[k === 'color' ? 'color' : k]);
      lab.classList.remove('flash');
      if (changed.has(k)) { void lab.offsetWidth; lab.classList.add('flash'); }
    });
    ui.measGrid.innerHTML = '';
    const keys = P.FIELDS.map((x) => x.key).filter((k) => d.measurements && d.measurements[k]);
    keys.forEach((k) => {
      const lab = el('label', changed.has('m.' + k) ? 'flash' : '');
      lab.append(P.fieldLabel(k, 'en') + (d.measurements[k].unit === 'cm' ? ' (cm)' : ''));
      const inp = el('input'); inp.value = d.measurements[k].value; inp.inputMode = 'decimal'; inp.dataset.m = k;
      inp.addEventListener('change', () => { const v = Number(inp.value); if (v > 0) tapEdit({ measurements: { [k]: { value: v, unit: d.measurements[k].unit } } }); });
      lab.appendChild(inp);
      ui.measGrid.appendChild(lab);
    });
    if (!keys.length) ui.measGrid.appendChild(el('p', 'none', 'No measurements yet. Say "chest 36, waist 30".'));
    ui.notesRow.innerHTML = '';
    (d.notes || []).forEach((n) => ui.notesRow.appendChild(el('span', '', n)));
  }

  function tapEdit(patch) {
    const d = agent.editDraft(patch);
    if (d) renderDraft({ draft: d, mode: agent.state().mode, changed: [] });
  }
  ui.draftForm.addEventListener('change', (e) => {
    const n = e.target.name;
    if (!n) return;
    const v = e.target.value.trim();
    if (n === 'colorFabric') { tapEdit({ color: v || null }); return; }
    if (n === 'advance') { tapEdit({ advance: Number(v) || 0 }); return; }
    tapEdit({ [n]: v || null });
  });
  $('#draftSave').addEventListener('click', async () => {
    const st = agent.state();
    if (!st.draft || !st.draft.customer || !st.draft.garment) { toast('Customer and garment are needed.'); return; }
    queue = queue.then(async () => { const r = await agent.confirmByTap(); if (r) { addBubble('bot', r.say, null, r.action); renderDraft(r); await onAction(r.action); speak(r.say, r.lang); } });
  });
  $('#draftCancel').addEventListener('click', () => handleText('cancel', { engine: 'tap', silent: true }));

  // ------------------------------------------------------------ lists --
  function statusPill(s) { return el('span', 'pill ' + s, s); }
  function orderRow(o) {
    const r = el('div', 'row' + (o.id === highlightId ? ' hl' : ''));
    r.tabIndex = 0;
    const main = el('div');
    main.appendChild(el('div', 'who', o.customer));
    main.appendChild(el('div', 'what', [o.color, o.garment].filter(Boolean).join(' ') + ' · #' + o.id + (o.offline ? ' · not synced' : '')));
    r.appendChild(main);
    r.appendChild(el('span', 'when', P.formatDate(o.delivery, new Date())));
    r.appendChild(statusPill(o.status));
    r.addEventListener('click', () => openOrder(o.id));
    r.addEventListener('keydown', (e) => { if (e.key === 'Enter') openOrder(o.id); });
    return r;
  }
  function group(title, orders, cls) {
    const g = el('div', 'group');
    g.appendChild(el('h3', cls || '', title + ' (' + orders.length + ')'));
    if (!orders.length) g.appendChild(el('div', 'none', 'Nothing here.'));
    orders.forEach((o) => g.appendChild(orderRow(o)));
    return g;
  }
  function renderLists() {
    const q = ui.search.value.trim().toLowerCase();
    let orders = store.cache.slice();
    if (q) orders = orders.filter((o) => (o.customer + ' ' + o.garment + ' ' + (o.color || '') + ' ' + o.id).toLowerCase().includes(q));
    ui.lists.innerHTML = '';
    const today = P.toISO(new Date());
    const tomorrow = P.toISO(P.addDays(new Date(), 1));
    if (tab === 'due') {
      const open = orders.filter((o) => o.status !== 'delivered').sort((a, b) => String(a.delivery).localeCompare(String(b.delivery)));
      const late = open.filter((o) => o.delivery < today);
      if (late.length) ui.lists.appendChild(group('Late', late, 'late'));
      ui.lists.appendChild(group('Today · Aaj', open.filter((o) => o.delivery === today)));
      ui.lists.appendChild(group('Tomorrow · Kal', open.filter((o) => o.delivery === tomorrow)));
      const later = open.filter((o) => o.delivery > tomorrow);
      if (later.length) ui.lists.appendChild(group('Later', later));
    } else {
      orders.sort((a, b) => String(b.createdAt).localeCompare(String(a.createdAt)));
      ui.lists.appendChild(group('All orders', orders));
    }
  }
  function setTab(t) {
    tab = t;
    document.querySelectorAll('.tab').forEach((b) => { const on = b.dataset.tab === t; b.classList.toggle('active', on); b.setAttribute('aria-selected', on); });
    renderLists();
  }
  document.querySelectorAll('.tab').forEach((b) => b.addEventListener('click', () => setTab(b.dataset.tab)));
  ui.search.addEventListener('input', renderLists);

  function openOrder(id) {
    const o = store.cache.find((x) => x.id === id);
    if (!o) return;
    const d = ui.detail;
    d.innerHTML = '';
    d.className = 'detail';
    d.appendChild(el('h3', '', o.customer + ' · ' + o.garment));
    d.appendChild(el('p', 'sub', 'Order #' + o.id + ' · due ' + P.formatDate(o.delivery, new Date()) + (o.phone ? ' · ' + o.phone : '')));
    const tbl = el('table');
    P.FIELDS.forEach((f) => { if (o.measurements && o.measurements[f.key]) { const tr = el('tr'); tr.appendChild(el('td', '', f.label)); tr.appendChild(el('td', '', o.measurements[f.key].value + (o.measurements[f.key].unit === 'cm' ? ' cm' : '"'))); tbl.appendChild(tr); } });
    [['Colour / fabric', [o.color, o.fabric].filter(Boolean).join(' ')], ['Design', (o.notes || []).join(', ')], ['Total', o.price ? '₹' + o.price : ''], ['Advance', o.advance ? '₹' + o.advance : ''],
      ['Balance', o.price ? '₹' + Math.max(0, o.price - (o.advance || 0)) : '']].forEach(([k, v]) => { if (v) { const tr = el('tr'); tr.appendChild(el('td', '', k)); tr.appendChild(el('td', '', v)); tbl.appendChild(tr); } });
    d.appendChild(tbl);
    const sr = el('div', 'status-row');
    ['received', 'cutting', 'stitching', 'ready', 'delivered'].forEach((s) => {
      const b = el('button', s === o.status ? 'on' : '', s);
      b.addEventListener('click', async () => { await store.update(o.id, { status: s }); renderLists(); openOrder(o.id); });
      sr.appendChild(b);
    });
    d.appendChild(sr);
    const past = store.cache.filter((x) => x.customer === o.customer && x.id !== o.id);
    if (past.length) d.appendChild(el('p', 'history', 'Other orders for ' + o.customer + ': ' + past.map((x) => x.garment + ' #' + x.id).join(', ')));
    const wa = el('a', 'primary', 'WhatsApp customer');
    const msg = window.SilaiDialog.T.hi.wa(o, config.shopName || 'Silai Saathi Tailors');
    wa.href = 'https://wa.me/' + (o.phone ? '91' + o.phone : '') + '?text=' + encodeURIComponent(msg);
    wa.target = '_blank'; wa.rel = 'noopener'; wa.style.display = 'inline-block'; wa.style.textDecoration = 'none';
    d.appendChild(wa);
    if (typeof ui.dialog.showModal === 'function') ui.dialog.showModal(); else ui.dialog.setAttribute('open', '');
  }

  // ------------------------------------------------------------ misc ui --
  let toastTimer;
  function toast(msg) { ui.toast.textContent = msg; ui.toast.hidden = false; clearTimeout(toastTimer); toastTimer = setTimeout(() => { ui.toast.hidden = true; }, 4200); }
  function setOnline(on) { ui.netChip.textContent = on ? '● Online' : '● Offline, saving on phone'; ui.netChip.className = 'chip ' + (on ? 'ok' : 'warn'); }
  window.addEventListener('online', () => store.refresh());
  window.addEventListener('offline', () => setOnline(false));

  const EXAMPLES = [
    'Riya ka blue suit banana hai. Chest 36, waist 30, sleeves 22 inches, neck round rakhna aur Friday tak ready kar dena.',
    'nahi, waist 31',
    'haan',
    'Kal kin customers ke kapde deliver karne hain?',
    'Riya ke last suit ki measurements kya thi?',
    'Priya ke naap batao',
    'Amit ne 500 advance diya',
    'Meena ka blouse ready hai',
    'Sharma ji ka kurta, lambai chalis, kamar 300, parson tak'
  ];
  EXAMPLES.forEach((t) => {
    const b = el('button', '', t.length > 46 ? t.slice(0, 44) + '…' : t);
    b.title = t;
    b.addEventListener('click', () => handleText(t, { engine: 'example' }));
    $('#examples').appendChild(b);
  });

  // settings
  const sBtn = $('#settingsBtn');
  sBtn.addEventListener('click', () => { const s = $('#settings'); s.hidden = !s.hidden; sBtn.setAttribute('aria-expanded', String(!s.hidden)); });
  $('#optSpeak').checked = settings.speak;
  $('#optHandsFree').checked = settings.handsFree;
  $('#optLang').value = settings.lang;
  const saveSettings = () => ls.set('silai.settings', settings);
  $('#optSpeak').addEventListener('change', (e) => { settings.speak = e.target.checked; saveSettings(); });
  $('#optHandsFree').addEventListener('change', (e) => { settings.handsFree = e.target.checked; saveSettings(); });
  $('#optLang').addEventListener('change', (e) => { settings.lang = e.target.value; saveSettings(); });
  $('#optVoice').addEventListener('change', (e) => { settings.voice = e.target.value; saveSettings(); });
  $('#resetDemo').addEventListener('click', async () => {
    try { await fetch('/api/reset-demo', { method: 'POST' }); store.queue = []; store.cache = []; await store.refresh(); toast('Demo data reset.'); } catch (e) { toast('Server not reachable.'); }
  });

  // ------------------------------------------------------------- start --
  async function init() {
    if ('speechSynthesis' in window) { loadVoices(); speechSynthesis.onvoiceschanged = loadVoices; }
    try { const r = await fetch('/api/config'); if (r.ok) config = await r.json(); } catch (e) { setOnline(false); }
    agent = window.SilaiDialog.createAgent({ store, shopName: config.shopName || 'Silai Saathi Tailors' });
    chooseEngine();
    await store.refresh();
    addBubble('bot', 'Namaste! Main Silai Saathi hoon. Order boliye, jaise: "Riya ka blue suit, chest 36, waist 30, Friday tak." Ya poochiye: "Kal ki deliveries batao."');
    if ('serviceWorker' in navigator && location.protocol !== 'file:') navigator.serviceWorker.register('sw.js').catch(() => {});
  }
  init();
})();
