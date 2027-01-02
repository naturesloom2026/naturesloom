/* Natures Loom storefront
   Catalog comes from a published Google Sheet (CSV). Pictures live in ./images/.
   Layout and behaviour follow store.html: item pages, picture viewer, search and filters,
   WhatsApp enquiry. No backend is needed. */
(() => {
  'use strict';

  /* ================= CONFIG: edit these ================= */
  const CONFIG = {
    storeName: 'Natures Loom',
    csvUrl: "https://docs.google.com/spreadsheets/d/e/2PACX-1vSLSlsXPfA_0yaGUVzusbikI7EDs7qPC3na2pa6PMbtrQUoTTY-ZiA2tAaJkd4CvI1pVYJdQa81f2vP/pub?gid=0&single=true&output=csv",
    whatsapp: '918088498045',   // country code + number, or a full wa.me link
    instagram: '@naturesloom2026',              // username or link; leave empty to hide the icon
    imageDir: './images/',
    // Offer bar at the top. Add several lines to rotate them; leave the list empty to hide the bar.
    announcements: [
      'New arrivals every week. Order on WhatsApp!',
      'Flat 20% off on selected sarees this week',
      'Ships across India. Message us for details',
    ],
    priceBands: [1500, 3000, 5000, 10000],   // "Under ₹…" quick filters; leave empty to hide
   };
  /* ====================================================== */

  const $ = (s) => document.querySelector(s);

  const ICONS = {
    whatsapp: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M21 11.5a8.38 8.38 0 0 1-.9 3.8 8.5 8.5 0 0 1-7.6 4.7 8.38 8.38 0 0 1-3.8-.9L3 21l1.9-5.7a8.38 8.38 0 0 1-.9-3.8 8.5 8.5 0 0 1 4.7-7.6 8.38 8.38 0 0 1 3.8-.9h.5a8.48 8.48 0 0 1 8 8v.5z"/><g transform="translate(6.96 6.7) scale(.42)"><path d="M22 16.92v3a2 2 0 0 1-2.18 2 19.79 19.79 0 0 1-8.63-3.07 19.5 19.5 0 0 1-6-6 19.79 19.79 0 0 1-3.07-8.67A2 2 0 0 1 4.11 2h3a2 2 0 0 1 2 1.72 12.84 12.84 0 0 0 .7 2.81 2 2 0 0 1-.45 2.11L8.09 9.91a16 16 0 0 0 6 6l1.27-1.27a2 2 0 0 1 2.11-.45 12.84 12.84 0 0 0 2.81.7A2 2 0 0 1 22 16.92z"/></g></svg>',
    instagram: '<svg viewBox="0 0 24 24" aria-hidden="true"><rect x="2" y="2" width="20" height="20" rx="5"/><path d="M16 11.37A4 4 0 1 1 12.63 8 4 4 0 0 1 16 11.37z"/><path d="M17.5 6.5h.01"/></svg>',
  };

  /* ---------- State ---------- */
  let items = [];
  let loaded = false;
  let query = '', catFilter = '', statusFilter = '', priceMax = 0;
  let lastScroll = 0;
  let lbList = [], lbIdx = 0, lbReturn = null;

  /* ---------- Small helpers ---------- */
  function h(tag, attrs = {}, ...kids) {
    const e = document.createElement(tag);
    for (const [k, v] of Object.entries(attrs)) {
      if (v == null || v === false) continue;
      if (k === 'class') e.className = v;
      else if (k === 'text') e.textContent = v;
      else if (k.startsWith('on')) e.addEventListener(k.slice(2), v);
      else e.setAttribute(k, v === true ? '' : v);
    }
    kids.flat().forEach((kid) => {
      if (kid == null) return;
      e.append(kid.nodeType ? kid : document.createTextNode(kid));
    });
    return e;
  }

  const norm = (s) => String(s ?? '').toLowerCase().replace(/[\s_\-]+/g, '');
  const isUrl = (s) => /^https?:\/\//i.test(s);

  const inr0 = new Intl.NumberFormat('en-IN', { style: 'currency', currency: 'INR', maximumFractionDigits: 0 });
  const inr2 = new Intl.NumberFormat('en-IN', { style: 'currency', currency: 'INR', minimumFractionDigits: 2 });

  function priceText(raw) {
    const s = String(raw ?? '').trim();
    if (!s) return '';
    const n = parseFloat(s.replace(/[^0-9.]/g, ''));
    if (!Number.isFinite(n)) return s; // text such as "Ask for price"
    return Number.isInteger(n) ? inr0.format(n) : inr2.format(n);
  }

  // Accepts "kurta-01.jpg", "images/kurta-01.jpg", "./images/kurta-01.jpg" or a full URL
  function resolveImage(value) {
    let f = String(value ?? '').trim();
    if (!f) return '';
    if (/^(https?:)?\/\//i.test(f) || f.startsWith('data:')) return f;
    f = f.replace(/\\/g, '/').replace(/^\.?\//, '').replace(/^images\//i, '');
    return CONFIG.imageDir + f.split('/').map(encodeURIComponent).join('/');
  }

  const splitList = (v) => String(v ?? '').split(/[\n,;|]+/).map((s) => s.trim()).filter(Boolean);
  // Same separators, but keeps blank entries so each value stays lined up with its picture
  const splitKeep = (v) => String(v ?? '').split(/[\n,;|]/).map((s) => s.trim());

  function statusClass(s) {
    const x = String(s || '').toLowerCase();
    if (!x) return '';
    if (/sold|out of stock|unavailable|not available/.test(x)) return 'sold';
    if (/coming/.test(x)) return 'soon';
    if (/new/.test(x)) return 'new';
    if (/available|in stock/.test(x)) return 'ok';
    return '';
  }

  /* ---------- WhatsApp / Instagram links ---------- */
  function waBase() {
    const s = String(CONFIG.whatsapp || '').trim();
    if (!s) return '';
    if (isUrl(s)) return s;
    const d = s.replace(/\D/g, '');
    return d ? 'https://wa.me/' + d : '';
  }

  function waWithText(text) {
    const base = waBase();
    if (!base) return '';
    try {
      const u = new URL(base);
      if (/(^|\.)wa\.me$|(^|\.)whatsapp\.com$/i.test(u.hostname)) {
        u.searchParams.set('text', text);
        return u.toString();
      }
    } catch (e) { /* fall through */ }
    return base;
  }

  function igLink(s) {
    s = String(s || '').trim();
    if (!s) return '';
    if (isUrl(s)) return s;
    if (/^(www\.)?instagram\.com\//i.test(s)) return 'https://' + s;
    const name = s.replace(/^@/, '').replace(/[^\w.]/g, '');
    return name ? 'https://instagram.com/' + name : '';
  }

  /* ---------- Header ---------- */
  function setupHeader() {
    const logo = $('#logo img');
    if (logo) {
      const ok = () => $('#top').classList.add('has-logo');
      const bad = () => logo.parentElement.remove();
      if (logo.complete) (logo.naturalWidth ? ok() : bad());
      else { logo.addEventListener('load', ok); logo.addEventListener('error', bad); }
    }
    const box = $('#social');
    box.replaceChildren();
    [
      ['whatsapp', 'WhatsApp', waWithText('Hi ' + CONFIG.storeName + '!')],
      ['instagram', 'Instagram', igLink(CONFIG.instagram)],
    ].forEach(([k, label, href]) => {
      if (!href) return;
      const a = h('a', { class: 'soc ' + k, href, target: '_blank', rel: 'noopener noreferrer', 'aria-label': label, title: label });
      a.innerHTML = ICONS[k];
      box.append(a);
    });
    const bar = $('#bar');
    const msgs = (CONFIG.announcements || []).filter(Boolean);
    if (bar && msgs.length) {
      let n = 0;
      bar.textContent = msgs[0];
      bar.hidden = false;
      if (msgs.length > 1) setInterval(() => { n = (n + 1) % msgs.length; bar.textContent = msgs[n]; }, 4500);
    }
    const wa = waWithText('Hi ' + CONFIG.storeName + '!');
    if (wa) {
      const fab = h('a', { class: 'fab', href: wa, target: '_blank', rel: 'noopener noreferrer', 'aria-label': 'Chat on WhatsApp' });
      fab.innerHTML = ICONS.whatsapp;
      document.body.append(fab);
    }
    $('#foot').textContent = '© ' + new Date().getFullYear() + ' ' + CONFIG.storeName;
  }

  /* ---------- Data ---------- */
  const KNOWN = new Set(['name', 'title', 'price', 'category', 'sizes', 'description', 'status', 'stockstatus', 'code', 'imagefile', 'moreimages', 'imagestatus', 'picturestatus', 'mrp', 'originalprice', 'regularprice']);
  // Never show columns that look like private business data, even if they end up in the published sheet
  const PRIVATE = /supplier|vendor|phone|mobile|contact|purchase|cost|buying|margin|profit/i;

  function normalizeRow(raw) {
    const row = {}, labels = {};
    for (const [k, v] of Object.entries(raw)) {
      if (k === '__parsed_extra') continue;
      const key = norm(k);
      if (!key) continue;
      row[key] = String(v ?? '').trim();
      labels[key] = String(k).trim();
    }
    const name = row.name || row.title;
    if (!name) return null;

    const status = row.status || row.stockstatus || '';
    const num = (s) => { const n = parseFloat(String(s ?? '').replace(/[^0-9.]/g, '')); return Number.isFinite(n) ? n : NaN; };
    const priceNum = num(row.price);
    const mrpRaw = row.mrp || row.originalprice || row.regularprice || '';
    const mrpNum = num(mrpRaw);
    const off = mrpNum > priceNum ? Math.round(((mrpNum - priceNum) / mrpNum) * 100) : 0; // NaN compares false

    // Pictures: cover (ImageFile) first, then MoreImages. ImageStatus lists one status per picture
    // in that same order; blanks are allowed (e.g. "Available, , Sold" leaves the 2nd picture without a badge).
    const files = [row.imagefile, ...splitList(row.moreimages)];
    const picStatus = splitKeep(row.imagestatus || row.picturestatus);
    const seen = new Set();
    const pics = [];
    files.forEach((f, i) => {
      const src = resolveImage(f);
      if (!src || seen.has(src)) return;
      seen.add(src);
      pics.push({ src, status: picStatus[i] || '' });
    });
    const images = pics.map((p) => p.src);

    const specs = Object.keys(row)
      .filter((k) => !KNOWN.has(k) && row[k] && !PRIVATE.test(labels[k]))
      .map((k) => ({ label: labels[k], value: row[k] }));

    return {
      name,
      price: priceText(row.price),
      priceNum,
      mrp: off ? priceText(mrpRaw) : '',
      off,
      category: row.category || '',
      sizes: splitList(row.sizes),
      description: row.description || '',
      status,
      sold: statusClass(status) === 'sold',
      code: row.code || '',
      images,
      pics,
      specs,
    };
  }

  function assignSlugs(list) {
    const used = new Set();
    list.forEach((it) => {
      const base = (it.code || it.name).toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '') || 'item';
      let s = base, n = 2;
      while (used.has(s)) s = base + '-' + n++;
      used.add(s);
      it.slug = s;
    });
  }

  function loadCatalog() {
    renderSkeleton();
    if (!CONFIG.csvUrl || CONFIG.csvUrl.includes('PASTE_YOUR')) {
      showError('The product sheet link is not set yet. Add your published Google Sheet CSV link in script.js.');
      return;
    }
    Papa.parse(CONFIG.csvUrl, {
      download: true,
      header: true,
      skipEmptyLines: 'greedy',
      transformHeader: (s) => s.trim(),
      complete: (res) => {
        const fields = (res.meta.fields || []).map(norm);
        if (!fields.includes('name') && !fields.includes('title')) {
          showError('The sheet is not published as CSV, or the Name column is missing.');
          return;
        }
        items = res.data.map(normalizeRow).filter(Boolean);
        assignSlugs(items);
        loaded = true;
        route();
      },
      error: () => showError('We could not load the collection. Check your connection and try again.'),
    });
  }

  /* ---------- Views ---------- */
  function showError(msg) {
    loaded = false;
    $('#view').replaceChildren(
      h('div', { id: 'msg', class: 'err', role: 'alert' }, msg + ' ', h('button', { type: 'button', onclick: loadCatalog, text: 'Try again' }))
    );
  }

  function renderSkeleton() {
    const grid = h('div', { class: 'grid', 'aria-hidden': 'true' },
      ...Array.from({ length: 8 }, () =>
        h('div', { class: 'card skeleton' },
          h('div', { class: 'ph' }),
          h('div', { class: 'meta' }, h('div', { class: 'line m' }), h('div', { class: 'line s' })))));
    $('#view').replaceChildren(h('div', { id: 'msg', role: 'status', text: 'Loading the collection…' }), grid);
    $('#view').setAttribute('aria-busy', 'true');
  }

  // Placeholder for a picture that is listed in the sheet but not uploaded yet (keeps its place and status badge)
  function phTile(label, status) {
    return h('div', { class: 'ph tile' },
      h('span', { text: label }),
      status ? h('span', { class: 'badge ' + statusClass(status), text: status }) : null);
  }

  function pic(src, alt, lazy) {
    if (!src) return h('div', { class: 'ph', text: 'Photo coming soon' });
    const img = h('img', { src, alt, decoding: 'async', loading: lazy ? 'lazy' : null });
    img.addEventListener('error', () => img.replaceWith(h('div', { class: 'ph', text: 'Photo coming soon' })), { once: true });
    return img;
  }

  /* ----- Home ----- */
  function home() {
    const v = $('#view');
    v.removeAttribute('aria-busy');
    if (!items.length) {
      v.replaceChildren(h('div', { id: 'msg', text: 'No items yet. Please check back soon.' }));
      return;
    }

    const cats = [...new Set(items.map((i) => i.category).filter(Boolean))];
    const stats = [...new Set(items.map((i) => i.status).filter(Boolean))];

    const q = h('input', { id: 'q', type: 'search', placeholder: 'Search by code or name', 'aria-label': 'Search by code or name', autocomplete: 'off' });
    const cf = cats.length > 1 ? h('select', { 'aria-label': 'Filter by category' }) : null;
    const sf = stats.length ? h('select', { 'aria-label': 'Filter by status' }) : null;
    const count = h('div', { id: 'count', class: 'count', role: 'status', 'aria-live': 'polite' });
    const grid = h('div', { class: 'grid', id: 'grid' });

    if (cf) { cf.add(new Option('All categories', '')); cats.forEach((c) => cf.add(new Option(c, c))); cf.value = cats.includes(catFilter) ? catFilter : ''; catFilter = cf.value; }
    if (sf) { sf.add(new Option('All statuses', '')); stats.forEach((s) => sf.add(new Option(s, s))); sf.value = stats.includes(statusFilter) ? statusFilter : ''; statusFilter = sf.value; }
    if (!cf) catFilter = '';
    if (!sf) statusFilter = '';
    q.value = query;

    const bandList = (CONFIG.priceBands || []).filter((b) => items.some((i) => i.priceNum <= b));
    if (priceMax && !bandList.includes(priceMax)) priceMax = 0;
    const bandBox = bandList.length ? h('div', { class: 'bands', role: 'group', 'aria-label': 'Filter by price' }) : null;
    if (bandBox) bandList.forEach((b) => bandBox.append(h('button', {
      type: 'button', class: 'band', 'aria-pressed': String(b === priceMax), text: 'Under ' + priceText(b),
      onclick: () => { priceMax = priceMax === b ? 0 : b; bandBox.querySelectorAll('.band').forEach((x, i) => x.setAttribute('aria-pressed', String(bandList[i] === priceMax))); draw(); },
    })));

    v.replaceChildren(...[h('div', { class: 'search' }, q, cf, sf), bandBox, count, grid].filter(Boolean));

    const draw = () => {
      query = q.value;
      if (cf) catFilter = cf.value;
      if (sf) statusFilter = sf.value;
      const terms = query.toLowerCase().split(/\s+/).filter(Boolean);
      grid.replaceChildren();
      let shown = 0;
      items.forEach((it) => {
        if (catFilter && it.category !== catFilter) return;
        if (statusFilter && it.status !== statusFilter) return;
        if (priceMax && !(it.priceNum <= priceMax)) return;
        const hay = [it.code, it.name, it.description, it.price, it.status, it.category, it.sizes.join(' '), it.specs.map((s) => s.value).join(' ')].join(' ').toLowerCase();
        if (!terms.every((t) => hay.includes(t))) return;
        shown++;
        const n = it.images.length;
        const card = h('a', { href: '#item/' + it.slug, class: 'card' + (it.sold ? ' sold-out' : ''), 'aria-label': it.name + (it.price ? ', ' + it.price : '') + (it.status ? ', ' + it.status : '') },
          pic(it.images[0], it.name, true),
          it.status ? h('span', { class: 'badge ' + statusClass(it.status), text: it.status }) : null,
          it.off ? h('span', { class: 'off', text: '-' + it.off + '%' }) : null,
          h('div', { class: 'meta' },
            h('div', { class: 't', text: it.name }),
            it.code ? h('div', { class: 'code', text: 'Code: ' + it.code }) : null,
            it.price ? h('div', { class: 'p' }, it.price, it.mrp ? h('s', { text: it.mrp }) : null) : null,
            n > 1 ? h('div', { class: 'count', text: n + ' pictures' }) : null));
        grid.append(card);
      });
      const filtered = terms.length || catFilter || statusFilter || priceMax;
      count.textContent = filtered ? (shown ? shown + ' of ' + items.length + ' items' : 'No items match. Try another word or clear the filters.') : '';
    };

    q.addEventListener('input', draw);
    if (cf) cf.addEventListener('change', draw);
    if (sf) sf.addEventListener('change', draw);
    q.addEventListener('keydown', (e) => {
      if (e.key !== 'Enter') return;
      const cards = grid.querySelectorAll('a.card');
      if (cards.length === 1) location.hash = cards[0].getAttribute('href');
      else q.blur();
    });
    draw();
  }

  /* ----- Item page ----- */
  function enquiry(it, size) {
    const bits = [];
    if (it.code) bits.push('Code: ' + it.code);
    if (size) bits.push('Size: ' + size);
    if (it.price) bits.push('Price: ' + it.price);
    const what = '“' + it.name + '”' + (bits.length ? ' (' + bits.join(', ') + ')' : '');
    let msg = it.sold
      ? 'Hi ' + CONFIG.storeName + '! Is ' + what + ' coming back in stock?'
      : 'Hi ' + CONFIG.storeName + '! I\'m interested in ' + what + '.';
    if (/^https?:$/.test(location.protocol)) msg += '\n' + location.href;
    return waWithText(msg);
  }

  function detail(slug) {
    const it = items.find((x) => x.slug === slug);
    const v = $('#view');
    v.removeAttribute('aria-busy');
    if (!it) { location.hash = ''; return; }

    v.innerHTML = '<a class="back" href="#">‹ Back to all items</a>' +
      '<div class="detail"><h2></h2><div class="status"></div><div class="code"></div><div class="price"></div>' +
      '<div class="specs"></div><p class="desc"></p><div class="sizes-slot"></div><div class="enq"></div><div class="hint" role="status" aria-live="polite"></div>' +
      '<div class="grid" id="shots"></div></div>';

    v.querySelector('h2').textContent = it.name;
    if (it.status) {
      const st = v.querySelector('.status');
      st.append(h('span', { class: 'badge inline ' + statusClass(it.status), text: it.status }));
    }
    v.querySelector('.code').textContent = it.code ? 'Code: ' + it.code : '';
    const pr = v.querySelector('.price');
    pr.append(it.price);
    if (it.mrp) pr.append(h('s', { text: it.mrp }), h('span', { class: 'off', text: '-' + it.off + '%' }));
    v.querySelector('.desc').textContent = it.description;
    v.querySelector('.desc').hidden = !it.description;

    const sp = v.querySelector('.specs');
    const rows = (it.category ? [{ label: 'Category', value: it.category }] : []).concat(it.specs);
    rows.forEach((r) => sp.append(h('span', {}, h('b', { text: r.label + ': ' }), r.value)));

    // Size selector (only when the sheet lists sizes and the piece is not sold)
    const needsSize = it.sizes.length > 0 && !it.sold;
    let size = '';
    const hint = v.querySelector('.hint');
    const slot = v.querySelector('.enq');
    const order = h('a', { class: 'btn-wa', target: '_blank', rel: 'noopener noreferrer' });
    order.innerHTML = ICONS.whatsapp + '<span></span>';
    const label = it.sold ? 'Ask if it\'s coming back' : (statusClass(it.status) === 'soon' ? 'Enquire on WhatsApp' : 'Order on WhatsApp');
    order.lastChild.textContent = label;

    const refresh = () => {
      const blocked = needsSize && !size;
      order.setAttribute('aria-disabled', String(blocked));
      order.href = blocked ? '#' : (enquiry(it, size) || '#');
      if (!blocked) hint.textContent = '';
    };

    if (needsSize) {
      const list = h('div', { class: 'size-list' });
      it.sizes.forEach((s) => {
        const input = h('input', { type: 'radio', name: 'size', value: s });
        input.addEventListener('change', () => { size = s; refresh(); });
        list.append(h('label', { class: 'size-opt' }, input, h('span', { text: s })));
      });
      v.querySelector('.sizes-slot').append(h('fieldset', { class: 'sizes' }, h('legend', { text: 'Choose a size' }), list));
    }

    order.addEventListener('click', (e) => {
      if (order.getAttribute('aria-disabled') === 'true') {
        e.preventDefault();
        hint.textContent = 'Choose a size to continue.';
      }
    });
    if (waBase()) { slot.append(order); refresh(); }

    document.title = it.name + ' – ' + CONFIG.storeName;

    // Pictures
    const grid = v.querySelector('#shots');
    const failed = new Set();
    if (!it.pics.length) grid.append(phTile('Photos coming soon'));
    it.pics.forEach((pic, i) => {
      const cls = statusClass(pic.status);
      const img = h('img', { src: pic.src, alt: it.name + (pic.status ? ', ' + pic.status : ''), decoding: 'async', loading: 'lazy' });
      const btn = h('button', {
        type: 'button',
        class: 'shot' + (cls === 'sold' ? ' sold-out' : ''),
        'aria-label': 'View larger picture of ' + it.name + (pic.status ? ' (' + pic.status + ')' : ''),
      }, img, pic.status ? h('span', { class: 'badge ' + cls, text: pic.status }) : null);
      img.addEventListener('error', () => {
        failed.add(pic.src);
        btn.replaceWith(phTile('Photo ' + (i + 1) + ' coming soon', pic.status));
      }, { once: true });
      btn.addEventListener('click', () => {
        const ok = it.pics.filter((p) => !failed.has(p.src));
        openLb(ok, ok.indexOf(pic), btn);
      });
      grid.append(btn);
    });
  }

  /* ---------- Lightbox ---------- */
  function showLb() {
    const p = lbList[lbIdx];
    $('#lb img').src = p.src;
    const b = $('#lb-badge');
    b.hidden = !p.status;
    b.textContent = p.status || '';
    b.className = 'badge ' + statusClass(p.status);
  }
  function openLb(list, idx, from) {
    if (!list.length) return;
    lbList = list; lbIdx = Math.max(0, idx); lbReturn = from || null;
    $('#lb').classList.toggle('single', list.length < 2);
    showLb();
    $('#lb').classList.add('on');
    $('#lb .x').focus();
  }
  function closeLb() {
    $('#lb').classList.remove('on');
    if (lbReturn && document.contains(lbReturn)) lbReturn.focus();
    lbReturn = null;
  }
  function step(d) {
    if (lbList.length < 2) return;
    lbIdx = (lbIdx + d + lbList.length) % lbList.length;
    showLb();
  }
  $('#lb').addEventListener('click', (e) => {
    const c = e.target.className;
    if (c === 'x' || e.target.id === 'lb') closeLb();
    else if (c === 'pv') step(-1);
    else if (c === 'nx') step(1);
  });
  document.addEventListener('keydown', (e) => {
    if (!$('#lb').classList.contains('on')) return;
    if (e.key === 'Escape') closeLb();
    if (e.key === 'ArrowLeft') step(-1);
    if (e.key === 'ArrowRight') step(1);
  });

  /* ---------- Routing ---------- */
  function route() {
    if (!loaded) return;
    $('#lb').classList.remove('on');
    const m = location.hash.match(/^#item\/([\w-]+)$/);
    if (m) {
      detail(m[1]);
      window.scrollTo(0, 0);
    } else {
      document.title = CONFIG.storeName;
      home();
      window.scrollTo(0, lastScroll);
    }
  }
  window.addEventListener('scroll', () => { if (!location.hash) lastScroll = window.scrollY; }, { passive: true });
  window.addEventListener('hashchange', route);

  /* ---------- Start ---------- */
  setupHeader();
  loadCatalog();
})();
