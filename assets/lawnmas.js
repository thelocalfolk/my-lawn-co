/*
  12 Days of Lawnmas: everything that changes day to day on the site.
  Schedule and copy: snippets/lm-config.liquid (window.LAWNMAS).
    - html classes: lm-on, lm-day-N, lm-look-<colour>, lm-free-ship (day 5)
    - top bar            [data-lm-bar]     snippets/lm-bar.liquid
    - homepage hero      [data-lm-hero]    sections/lm-hero.liquid
    - product page strip [data-lm-strip]   snippets/lm-strip.liquid
    - cart drawer line   [data-lm-cart]    snippets/lm-cart.liquid
    - sale prices on cards / product pages via the hidden [data-bf-sale] marker in snippets/price.liquid
    - free gift lines in the cart (hidden property _lm_gift), $0 gift products only
  Preview: ?lm_day=N (1-12, 13 = after, 0 = clear).
*/
(function () {
  var LM = window.LAWNMAS;
  if (!LM || !LM.enabled || !Array.isArray(LM.days)) return;

  var DAY_MS = 864e5;
  var START = Date.parse(LM.start + 'T00:00:00' + (LM.tz || '+11:00'));
  var live = !(window.Shopify && Shopify.theme && Shopify.theme.role && Shopify.theme.role !== 'main');

  // ---- which day is it ----------------------------------------------------
  var forced = null;
  try {
    var q = (location.search.match(/[?&]lm_day=(\d+)/) || [])[1];
    if (q !== undefined) {
      if (q === '0') sessionStorage.removeItem('lm_day');
      else sessionStorage.setItem('lm_day', q);
    }
    var s = sessionStorage.getItem('lm_day');
    if (s) forced = parseInt(s, 10);
  } catch (e) {}
  if (!forced && LM.designMode) forced = 1;
  var loadedAt = Date.now();

  function dayNumber(now) {
    if (forced) return forced;
    return Math.floor((now - START) / DAY_MS) + 1;
  }
  // in preview, pretend it is 9:30am on that day so the countdown looks real
  function clock() {
    if (!forced) return Date.now();
    return START + (forced - 1) * DAY_MS + 9.5 * 36e5 + (Date.now() - loadedAt);
  }
  function today() {
    var n = dayNumber(clock());
    return n >= 1 && n <= LM.days.length ? LM.days[n - 1] : null;
  }
  function dayStart(n) { return START + (n - 1) * DAY_MS; }
  function dayDate(n) {
    // label like "Fri 11 Dec" in store time
    var d = new Date(Date.parse(LM.start + 'T12:00:00Z') + (n - 1) * DAY_MS);
    return ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'][d.getUTCDay()] + ' ' + d.getUTCDate() + ' Dec';
  }

  var day = today();
  var root = document.documentElement;
  if (!day) {
    var after = dayNumber(clock()) > LM.days.length;
    root.classList.add(after ? 'lm-after' : 'lm-before');
    // after the campaign, only take leftover gift lines out of open carts
    if (after) runGifts(null);
    return;
  }
  root.classList.add('lm-on', 'lm-day-' + day.n, 'lm-look-' + day.look);
  if (day.freeShipping) root.classList.add('lm-free-ship');

  // ---- helpers ------------------------------------------------------------
  function money(cents, opts) {
    var amount = (cents / 100).toFixed(2);
    if (opts && opts.short && amount.slice(-3) === '.00') amount = amount.slice(0, -3);
    amount = amount.replace(/\B(?=(\d{3})+(?!\d))/g, ',');
    return (LM.money || '${{amount}}').replace(/\{\{\s*amount[a-z_]*\s*\}\}/, amount);
  }
  function pad(n) { return (n < 10 ? '0' : '') + n; }
  function left(now) {
    var s = Math.max(0, Math.floor((dayStart(day.n + 1) - now) / 1000));
    return { h: Math.floor(s / 3600), m: Math.floor(s % 3600 / 60), s: s % 60 };
  }
  function esc(t) { return String(t).replace(/[&<>"]/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]; }); }
  function matches(rule, handle) {
    if (!rule || !handle) return false;
    if (rule.only === 'all') return true;
    if (rule.only === 'rescue') return handle === LM.rescue;
    if (rule.only === 'bundles') return LM.bundles.indexOf(handle) !== -1;
    return Array.isArray(rule.only) && rule.only.indexOf(handle) !== -1;
  }
  function sale(cents, pct) { return cents - Math.round(cents * pct / 100); }
  var xmas = Date.parse(LM.xmasCutoff + 'T00:00:00' + LM.tz) + DAY_MS;
  function xmasLine(now) {
    if (now >= xmas) return '';
    return now >= xmas - DAY_MS ? 'Last day to order for Christmas delivery' : 'Order by Mon 14 Dec for Christmas delivery';
  }

  // ---- top bar --------------------------------------------------------------
  function bar() {
    var el = document.querySelector('[data-lm-bar]');
    if (!el || el.getAttribute('data-lm-ready')) return;
    el.setAttribute('data-lm-ready', '1');
    // one bar: today's Lawnmas deal, rotating with the store's usual announcements (still edited in Shopify)
    var slides = ['<a class="lm-bar__in lm-bar__slide is-on" href="' + esc(day.url) + '">' +
      '<span class="lm-bar__day">Day ' + day.n + ' of 12</span>' +
      '<span class="lm-bar__text">' + esc(day.bar) + '</span>' +
      '<span class="lm-bar__timer">Ends in <b data-lm-t></b></span>' +
      '<span class="lm-bar__cta">' + esc(day.cta) + ' →</span></a>'];
    var seen = {};
    var msgs = document.querySelectorAll('.utility-bar .announcement-bar__message');
    for (var i = 0; i < msgs.length; i++) {
      var t = msgs[i].textContent.replace(/\s+/g, ' ').trim();
      if (!t || seen[t.toLowerCase()]) continue;
      seen[t.toLowerCase()] = 1;
      // day 5: "free shipping over $300" would contradict today's offer
      if (day.freeShipping && /free shipping on orders over/i.test(t)) continue;
      var link = msgs[i].closest('a');
      slides.push('<a class="lm-bar__in lm-bar__slide" href="' + esc(link ? link.getAttribute('href') : day.url) + '"><span class="lm-bar__text lm-bar__text--caps">' + esc(t) + '</span></a>');
    }
    el.innerHTML = '<div class="lm-bar__track">' + slides.join('') + '</div>';
    el.hidden = false;
    document.documentElement.classList.add('lm-one-bar');
    var all = el.querySelectorAll('.lm-bar__slide'), k = 0;
    if (all.length > 1) setInterval(function () {
      all[k].classList.remove('is-on'); k = (k + 1) % all.length; all[k].classList.add('is-on');
    }, k === 0 ? 6000 : 4000);
  }

  // ---- homepage hero + calendar ----------------------------------------------
  function hero() {
    var els = document.querySelectorAll('[data-lm-hero]:not([data-lm-ready])');
    for (var i = 0; i < els.length; i++) {
      var el = els[i];
      el.setAttribute('data-lm-ready', '1');
      var q = function (s) { return el.querySelector(s); };
      var photos = JSON.parse(el.getAttribute('data-lm-photos') || '[]');
      var set = function (s, t) { var e = q(s); if (e) e.textContent = t; };
      set('[data-lm-daynum]', day.n);
      set('[data-lm-doornum]', day.n);
      set('[data-lm-title]', day.title.replace(/ (\S+)$/, '\u00a0$1'));
      set('[data-lm-text]', day.text);
      set('[data-lm-tag]', day.tag || '');
      set('[data-lm-date]', dayDate(day.n));
      var x = xmasLine(clock());
      var xe = q('[data-lm-xmas]');
      if (xe) { xe.textContent = x; xe.hidden = !x; }
      var a = q('[data-lm-cta]'); a.textContent = day.cta; a.href = day.url;
      var img = q('[data-lm-photo]');
      if (img && photos[(day.photo || day.n) - 1]) { img.src = photos[(day.photo || day.n) - 1]; img.style.objectPosition = day.pos || 'center'; img.alt = day.title; }
      if (day.n >= 10) el.classList.add('lm-hero--2digit');
      // calendar grid: today's door stands open on a photo, past days show the deal, later days stay closed
      var cal = q('[data-lm-cal]');
      if (cal) {
        var gift = '<svg class="lm-cal__gift" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.6" aria-hidden="true"><rect x="3" y="9" width="18" height="12" rx="1"/><path d="M2 9h20M12 9v12M12 9c-2-4-6-5-6-2s4 2 6 2c2 0 6 1 6-2s-4-2-6 2"/></svg>';
        cal.innerHTML = LM.days.map(function (d) {
          var state = d.n < day.n ? 'past' : d.n === day.n ? 'now' : 'next';
          var date = '<small>Day</small>' + d.n; // the calendar counts Day 1 to Day 12
          var inner;
          if (state === 'now') {
            // behind the door: a photo when it shows the product, otherwise the deal in words
            var win = d.reveal
              ? '<span class="lm-cal__win lm-cal__win--text"><b>' + esc(d.reveal.split('|')[0]) + '</b><small>' + esc(d.reveal.split('|')[1] || '') + '</small></span>'
              : '<span class="lm-cal__win" style="background-image:url(' + esc(photos[(d.photo || d.n) - 1] || '') + ');background-position:' + esc(d.pos || 'center') + '"></span>';
            inner = '<span class="lm-cal__box">' + win + '<span class="lm-cal__door"><b>' + date + '</b></span></span>' +
              (d.reveal ? '' : '<span class="lm-cal__tag">' + esc(d.tag || 'Today') + '</span>');
          } else if (state === 'past') {
            inner = '<span class="lm-cal__date">' + date + '</span><span class="lm-cal__what"><s>' + esc(d.tag || '') + '</s></span>';
          } else {
            // later days: a closed door people can open, but the deal stays a blurred secret until its day
            inner = '<button type="button" class="lm-cal__box lm-cal__peek" aria-label="Day ' + d.n + ' opens ' + esc(dayDate(d.n)) + '">' +
              '<span class="lm-cal__win lm-cal__win--soon"><b aria-hidden="true">?</b><small>Opens ' + esc(dayDate(d.n).slice(4)) + '</small></span>' +
              '<span class="lm-cal__door lm-cal__door--shut"><b>' + date + '</b>' + gift + '</span></button>';
          }
          return '<li class="lm-cal__day lm-cal__day--' + state + (d.n % 4 === 1 ? ' lm-cal__day--edge' : '') + '"' + (state === 'now' ? ' aria-current="date"' : '') +
            ' aria-label="' + esc(dayDate(d.n) + (state === 'past' ? ', opened' : state === 'now' ? ', today: ' + (d.tag || '') : '')) + '">' + inner + '</li>';
        }).join('');
      }
      if (cal) cal.addEventListener('click', function (ev) {
        var b = ev.target.closest('.lm-cal__peek');
        if (b) { var li = b.closest('.lm-cal__day'); if (!li.classList.contains('lm-peek')) jingle(); li.classList.toggle('lm-peek'); return; }
        // today's door: tap to swing it shut and open again, with a jingle
        if (ev.target.closest('.lm-cal__day--now .lm-cal__box')) {
          el.classList.remove('lm-open');
          setTimeout(function () { el.classList.add('lm-open'); jingle(); }, 420);
        }
      });
      el.hidden = false;
      // swing today's door open once the hero is on screen
      requestAnimationFrame(function () { setTimeout(function () { el.classList.add('lm-open'); }, 350); });
    }
  }

  // ---- product page strip ----------------------------------------------------
  function pdpHandle() {
    var m = location.pathname.match(/\/products\/([^/?#]+)/);
    return m ? decodeURIComponent(m[1]) : null;
  }
  function strip() {
    var els = document.querySelectorAll('[data-lm-strip]:not([data-lm-ready])');
    if (!els.length) return;
    var handle = pdpHandle();
    var title = day.title, text = day.text;
    if (day.sale && !matches(day.sale, handle)) text = 'Today’s deal is on other products. ' + day.text;
    if (day.n === 8 && handle === LM.rescue) text = 'Add 3 to your cart and the third one is free.';
    for (var i = 0; i < els.length; i++) {
      var el = els[i];
      el.setAttribute('data-lm-ready', '1');
      el.querySelector('[data-lm-eyebrow]').textContent = 'The 12 days of Lawnmas · Day ' + day.n + ' of 12';
      el.querySelector('[data-lm-title]').textContent = title.replace(/\.$/, '');
      el.querySelector('[data-lm-text]').textContent = text;
      var btn = el.querySelector('[data-lm-add3]');
      if (btn) btn.hidden = !(day.rescueThree && handle === LM.rescue);
      var link = el.querySelector('[data-lm-link]');
      if (link) {
        var here = day.url.indexOf('/products/' + handle) !== -1;
        link.hidden = here;
        link.textContent = day.cta + ' →';
        link.href = day.url;
      }
      el.hidden = false;
    }
  }

  // ---- prices -----------------------------------------------------------------
  function prices() {
    var marks = document.querySelectorAll('[data-bf-sale][data-bf-handle]:not([data-lm-done])');
    for (var i = 0; i < marks.length; i++) {
      var m = marks[i];
      m.setAttribute('data-lm-done', '');
      var handle = m.getAttribute('data-bf-handle');
      var price = m.closest('.price');
      if (!price) continue;
      if (day.sale && matches(day.sale, handle)) {
        var was = parseInt(m.getAttribute('data-bf-sale'), 10);
        if (!(was > 0)) continue;
        var from = m.hasAttribute('data-bf-from') ? 'From ' : '';
        var old = price.querySelector(':scope > .bf-price');
        if (old) old.remove();
        var box = document.createElement('div');
        box.className = 'bf-price lm-price';
        box.innerHTML = '<span class="bf-price__now">' + from + money(sale(was, day.sale.pct)) + '</span><s class="bf-price__was">' + money(was) + '</s><span class="bf-price__tag">' + day.sale.pct + '% OFF TODAY</span>';
        price.appendChild(box);
        price.classList.add('bf-sale-on');
      } else if (day.priceTag && matches(day.priceTag, handle) && !price.querySelector('.lm-tag')) {
        var tag = document.createElement('span');
        tag.className = 'bf-price__tag lm-tag';
        tag.textContent = day.priceTag.text;
        price.appendChild(tag);
      }
    }
    appstle();
  }
  // product page subscription widget: show the sale price on the one-time option
  function appstle() {
    if (!day.sale || !matches(day.sale, pdpHandle())) return;
    var one = document.querySelector('.product__info-container .appstle_subscription_wrapper .appstle_one_time_details_wrapper .appstle_subscription_amount');
    if (!one || one.getAttribute('data-lm-out') === one.innerHTML) return;
    var was = Math.round(parseFloat(String(one.textContent).replace(/,/g, '').replace(/[^0-9.]/g, '')) * 100);
    if (!(was > 0)) return;
    one.innerHTML = money(sale(was, day.sale.pct)) + ' <s style="font-size:.8em;font-weight:500;color:#6B7F70">' + money(was) + '</s>';
    one.setAttribute('data-lm-out', one.innerHTML);
  }

  // ---- cart drawer line ---------------------------------------------------------
  function cartLine() {
    var els = document.querySelectorAll('[data-lm-cart]:not([data-lm-ready])');
    for (var i = 0; i < els.length; i++) {
      var el = els[i];
      el.setAttribute('data-lm-ready', '1');
      var paid = parseInt(el.getAttribute('data-paid') || '0', 10);
      var hasBundle = el.getAttribute('data-bundle') === 'true';
      var rescues = parseInt(el.getAttribute('data-rescue') || '0', 10);
      var msg = '', pct = null, done = false;
      var g = day.gift;
      if (g && g.min) {
        var item = g.key === 'voucher' ? 'a $20 voucher for next time' : g.key === 'thrive' ? 'a free Thrive' : g.key === 'rescue' ? 'a free Rescue' : 'a free gift';
        if (paid >= g.min) { msg = 'You’ve unlocked ' + item + '!'; done = true; }
        else msg = 'You’re <strong>' + money(g.min - paid) + '</strong> away from ' + item;
        if (day.sale) msg = day.sale.pct + '% off everything today. ' + msg;
        pct = Math.min(100, Math.round(paid * 100 / g.min));
      } else if (g && g.needs === 'bundle') {
        msg = hasBundle ? 'Your bundle comes with a $20 voucher for next time!' : 'Add any bundle and get a $20 voucher for next time';
        done = hasBundle;
      } else if (g && g.key === 'voucher') {
        msg = 'Your $20 voucher for next time is in your cart'; done = true;
      } else if (g) {
        msg = 'Your free Lawn Program (worth $40) is in your cart'; done = true;
        if (day.sale) msg = day.sale.pct + '% off everything today, plus your free Lawn Program';
      } else if (day.freeShipping) {
        msg = 'Free shipping on every order today'; done = true;
      } else if (day.rescueThree) {
        if (rescues >= 3) { msg = 'Your third Rescue is free!'; done = true; }
        else if (rescues === 2) msg = 'Add 1 more Rescue and it’s <strong>free</strong>';
        else msg = 'Buy 2 Rescues, get 1 free today';
      } else if (day.mystery) {
        msg = 'Use code <strong>MYSTERYCODE</strong> for 15% off everything today';
      } else if (day.sale) {
        msg = day.bar + ' today. Applied automatically at checkout.';
      }
      if (!msg) continue;
      el.innerHTML = '<p class="lm-cart__eyebrow">Lawnmas day ' + day.n + ' of 12</p><p class="lm-cart__text">' + (done ? '✔ ' : '') + msg + '</p>' +
        (pct !== null ? '<div class="lm-cart__track" role="progressbar" aria-valuemin="0" aria-valuemax="100" aria-valuenow="' + pct + '"><span style="width:' + pct + '%"></span></div>' : '');
      el.classList.toggle('lm-cart--done', done);
      el.hidden = false;
    }
  }

  // ---- countdowns ------------------------------------------------------------------
  function tick() {
    var now = clock();
    if (!forced && dayNumber(now) !== day.n) { location.reload(); return; }
    var t = left(now);
    var hms = pad(t.h) + ':' + pad(t.m) + ':' + pad(t.s);
    var ts = document.querySelectorAll('[data-lm-t]');
    for (var i = 0; i < ts.length; i++) ts[i].textContent = hms;
    var units = document.querySelectorAll('[data-lm-units]');
    for (var j = 0; j < units.length; j++) {
      units[j].querySelector('[data-lm-h]').textContent = pad(t.h);
      units[j].querySelector('[data-lm-m]').textContent = pad(t.m);
      units[j].querySelector('[data-lm-s]').textContent = pad(t.s);
    }
  }

  // ---- Christmas lights hanging under the header (every page) --------------
  function lights() {
    var host = document.querySelector('.header-wrapper');
    if (!host || host.querySelector('.lm-lights')) return;
    var cols = ['warm', 'leaf', 'warm', 'sky', 'warm', 'gold'];
    var li = '';
    for (var i = 0; i < 48; i++) li += '<i class="lm-bulb lm-bulb--' + cols[i % cols.length] + '"></i>';
    var el = document.createElement('div');
    el.className = 'lm-lights';
    el.setAttribute('aria-hidden', 'true');
    el.innerHTML = li;
    host.appendChild(el);
  }
  // A short sleigh-bell jingle when a door is opened (only ever after a click, so browsers allow the sound).
  var jctx = null, jbuf = null;
  function jingle() {
    try {
      var AC = window.AudioContext || window.webkitAudioContext; if (!AC) return;
      jctx = jctx || new AC(); if (jctx.state === 'suspended') jctx.resume();
      if (!jbuf) {
        var sr = jctx.sampleRate, len = Math.floor(sr * 1.1), d;
        jbuf = jctx.createBuffer(1, len, sr); d = jbuf.getChannelData(0);
        // four quick shakes, each a cluster of tiny bells (inharmonic partials, fast decay) plus a little rattle
        [[0, 1], [0.14, 0.6], [0.28, 0.85], [0.5, 0.45]].forEach(function (sh) {
          for (var n = 0; n < 9; n++) {
            var st = Math.floor(sr * (sh[0] + Math.random() * 0.045)), f0 = 2400 + Math.random() * 3200, amp = sh[1] * (0.5 + Math.random() * 0.5), ph = Math.random() * 6.28;
            var parts = [[1, 1, 9 + Math.random() * 6], [1.52, 0.55, 14], [2.13, 0.35, 18], [2.74, 0.2, 24]];
            for (var i = st; i < len; i++) {
              var t = (i - st) / sr, s = 0;
              for (var k = 0; k < 4; k++) s += parts[k][1] * Math.exp(-parts[k][2] * t) * Math.sin(6.2832 * f0 * parts[k][0] * t + ph * k);
              d[i] += s * amp * 0.1;
            }
            for (var r = 0; r < sr * 0.012 && st + r < len; r++) d[st + r] += (Math.random() * 2 - 1) * 0.1 * amp * (1 - r / (sr * 0.012));
          }
        });
      }
      var src = jctx.createBufferSource(), g = jctx.createGain();
      src.buffer = jbuf; src.playbackRate.value = 0.95 + Math.random() * 0.1; g.gain.value = 0.35;
      src.connect(g); g.connect(jctx.destination); src.start();
    } catch (e) {}
  }
  function render() { bar(); hero(); strip(); prices(); cartLine(); lights(); }
  var queued = false;
  function soon() { if (queued) return; queued = true; requestAnimationFrame(function () { queued = false; render(); }); }
  function start() {
    render(); tick();
    setInterval(tick, 1000);
    // cart drawer refreshes, quick add, filtering and variant changes all replace HTML
    new MutationObserver(soon).observe(document.body, { childList: true, subtree: true });
  }
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', start); else start();

  // ---- free gifts in the cart ---------------------------------------------------------
  // Adds the day's gift (qty 1, property _lm_gift) while the cart qualifies, removes it when not.
  // Gifts are $0 products, or real products (g.paid) made free by a Shopify automatic discount; check()
  // takes a real-product gift back out if the discount isn't making it free.
  runGifts(day);
  function runGifts(day) {
    var GIFT = '_lm_gift';
    // the preview day only drives gifts on an unpublished theme or in the editor
    var giftDay = forced && live && !LM.designMode ? (function () { var n = Math.floor((Date.now() - START) / DAY_MS) + 1; return n >= 1 && n <= 12 ? LM.days[n - 1] : null; })() : day;
    var g = giftDay && giftDay.gift;
    var product = g && LM.gifts[g.key];
    var nativeFetch = window.fetch.bind(window);
    var base = (window.Shopify && Shopify.routes && Shopify.routes.root) || '/';
    var running = false, again = false;

    function isGift(item) { return item.properties && item.properties[GIFT]; }
    // Real products as gifts (Thrive, Rescue: g.paid) are made free by a Shopify automatic discount.
    // If that discount isn't taking the full price off, the gift comes straight back out and isn't
    // added again this visit, so nobody is ever charged for a "free" gift.
    var FAIL = 'lm_gift_fail_' + (giftDay ? giftDay.n : 0);
    function failed() { try { return sessionStorage.getItem(FAIL) === '1'; } catch (e) { return false; } }
    function fail() { try { sessionStorage.setItem(FAIL, '1'); } catch (e) {} console.warn('[lawnmas gifts] the free-gift discount is not applying, so the gift was taken out'); }
    function check() {
      if (!g || !g.paid) return;
      return nativeFetch(base + 'cart.js', { headers: { Accept: 'application/json' } }).then(function (r) { return r.json(); }).then(function (cart) {
        var v = Number(product.variant), off = 0, lines = [];
        cart.items.forEach(function (it) { if (it.variant_id === v) { off += it.original_line_price - it.final_line_price; if (isGift(it)) lines.push(it.key); } });
        if (!lines.length || off >= Number(product.price)) return;
        fail();
        var u = {}; lines.forEach(function (k) { u[k] = 0; });
        return post('cart/update.js', { updates: u });
      });
    }
    function post(path, body) {
      return nativeFetch(base + path, { method: 'POST', headers: { 'Content-Type': 'application/json', Accept: 'application/json' }, body: JSON.stringify(body) }).then(function (r) { return r.json(); });
    }
    function wanted(cart) {
      if (!product || (Number(product.price) > 0 && !g.paid)) return null;
      if (g.paid && failed()) return null;
      var paid = cart.items.filter(function (it) { return !isGift(it) && !(it.properties && it.properties._bf_gift); });
      if (!paid.length) return null;
      // for a real-product gift, Shopify's discount doesn't count the gift product itself toward the spend
      // (e.g. Thrive in the cart doesn't count toward $150 on Day 7), so leave it out here too
      var subtotal = paid.reduce(function (s, it) { return s + (g.paid && it.product_id === Number(product.pid) ? 0 : it.final_line_price); }, 0);
      if (g.min && subtotal < g.min) return null;
      if (g.needs === 'bundle' && !paid.some(function (it) { return LM.bundles.indexOf(it.handle) !== -1; })) return null;
      return Number(product.variant);
    }
    function sync() {
      if (running) { again = true; return; }
      running = true;
      nativeFetch(base + 'cart.js', { headers: { Accept: 'application/json' } })
        .then(function (r) { return r.json(); })
        .then(function (cart) {
          var want = wanted(cart), have = false, updates = {}, changed = false;
          cart.items.forEach(function (it) {
            if (!isGift(it)) return;
            if (it.variant_id === want && !have) { have = true; if (it.quantity !== 1) updates[it.key] = 1; }
            else updates[it.key] = 0;
          });
          var p = Promise.resolve();
          if (Object.keys(updates).length) { changed = true; p = p.then(function () { return post('cart/update.js', { updates: updates }); }); }
          if (want && !have) {
            changed = true;
            var props = {}; props[GIFT] = 'Lawnmas day ' + giftDay.n;
            p = p.then(function () { return post('cart/add.js', { items: [{ id: want, quantity: 1, properties: props }] }); });
          }
          return p.then(function () { if (want) return check(); }).then(function () { if (changed || (g && g.paid && failed())) return refresh(); });
        })
        .catch(function (e) { console.error('[lawnmas gifts]', e); })
        .then(function () { running = false; if (again) { again = false; sync(); } });
    }
    function refresh() {
      if (document.getElementById('main-cart-items')) { location.reload(); return; }
      return nativeFetch(base + '?sections=cart-drawer,cart-icon-bubble').then(function (r) { return r.json(); }).then(function (sections) {
        var parser = new DOMParser();
        var drawer = document.querySelector('cart-drawer');
        if (drawer && sections['cart-drawer']) {
          var html = parser.parseFromString(sections['cart-drawer'], 'text/html');
          var inner = drawer.querySelector('#CartDrawer'), fresh = html.querySelector('#CartDrawer');
          if (inner && fresh) inner.innerHTML = fresh.innerHTML;
          var fd = html.querySelector('cart-drawer');
          if (fd) drawer.classList.toggle('is-empty', fd.classList.contains('is-empty'));
          var overlay = drawer.querySelector('#CartDrawer-Overlay');
          if (overlay && drawer.close) overlay.addEventListener('click', drawer.close.bind(drawer));
        }
        var bubble = document.getElementById('cart-icon-bubble');
        if (bubble && sections['cart-icon-bubble']) {
          var b = parser.parseFromString(sections['cart-icon-bubble'], 'text/html').querySelector('.shopify-section');
          if (b) bubble.innerHTML = b.innerHTML;
        }
      });
    }
    var timer;
    function later(ms) { clearTimeout(timer); timer = setTimeout(sync, ms == null ? 250 : ms); }
    var CART = /\/cart\/(add|change|update|clear)(\.js)?(\?|$)/;
    var prev = window.fetch;
    window.fetch = function (input, init) {
      var url = typeof input === 'string' ? input : input && input.url;
      var res = prev.apply(this, arguments);
      if (url && CART.test(String(url).split('#')[0])) res.then(function () { later(); }, function () {});
      return res;
    };
    if (typeof subscribe === 'function' && typeof PUB_SUB_EVENTS !== 'undefined') subscribe(PUB_SUB_EVENTS.cartUpdate, function () { later(); });
    // always run once, so yesterday's gift is taken out of a cart that is still open today
    later(0);
    document.addEventListener('visibilitychange', function () { if (document.visibilityState === 'visible') later(); });
  }
})();
