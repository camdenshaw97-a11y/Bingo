/* Shared by the TV page and the phone page. */
(function () {
  'use strict';
  var F = window.Game = {};
  var B = window.Bingo;

  // Change these to rename the game everywhere.
  F.TITLE = 'FRIEND BINGO';
  F.SUB = 'BINGO NIGHT';
  // Shown small on the start screens. Goes up with every change; CHANGELOG.md says what each one was.
  F.VERSION = '1.10.0';

  F.$ = function (sel, root) { return (root || document).querySelector(sel); };
  F.esc = function (s) {
    return String(s == null ? '' : s).replace(/[&<>"']/g, function (c) {
      return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c];
    });
  };
  F.plural = function (n, one, many) { return n + ' ' + (n === 1 ? one : (many || one + 's')); };
  F.clock = function (ms) {
    var s = Math.max(0, Math.ceil(ms / 1000)), m = Math.floor(s / 60), h = Math.floor(m / 60);
    s = s % 60; m = m % 60;
    return (h ? h + ':' + (m < 10 ? '0' : '') : '') + m + ':' + (s < 10 ? '0' : '') + s;
  };
  F.num = function (n) { return String(Math.round(n || 0)).replace(/\B(?=(\d{3})+(?!\d))/g, ','); };

  F.store = {
    get: function (k, d) { try { var v = localStorage.getItem(k); return v == null ? d : JSON.parse(v); } catch (e) { return d; } },
    set: function (k, v) { try { localStorage.setItem(k, JSON.stringify(v)); } catch (e) { /* private mode */ } },
    del: function (k) { try { localStorage.removeItem(k); } catch (e) { /* private mode */ } }
  };

  /* ---- live connection with automatic reconnect ---- */
  F.connect = function (opts) {
    var ws = null, timer = null, tries = 0, stopped = false;
    var myBuild = document.documentElement.getAttribute('data-build');
    function freshCheck() {
      if (!myBuild || !window.fetch) return;
      fetch('/version', { cache: 'no-store' }).then(function (r) { return r.ok ? r.text() : ''; }).then(function (v) {
        if (!/^[0-9a-f]{12}$/.test(v) || v === myBuild) return;
        var last = Number(F.store.get('fb.reloadAt', 0));
        if (Date.now() - last < 30000) return;
        F.store.set('fb.reloadAt', Date.now());
        try { sessionStorage.setItem('fb.auto', '1'); } catch (e) { /* private mode */ }
        location.reload();
      }).catch(function () { /* offline: try again next time */ });
    }
    function open() {
      timer = null;
      if (stopped) return;
      try { ws = new WebSocket((location.protocol === 'https:' ? 'wss://' : 'ws://') + location.host + '/ws'); } catch (e) { return retry(); }
      var mine = ws;
      mine.onopen = function () {
        tries = 0; freshCheck();
        if (opts.onStatus) opts.onStatus(true);
        var h = opts.hello && opts.hello();
        if (h) mine.send(JSON.stringify(h));
      };
      mine.onmessage = function (e) { var m; try { m = JSON.parse(e.data); } catch (err) { return; } opts.onMessage(m); };
      mine.onclose = function () { if (ws !== mine) return; if (opts.onStatus) opts.onStatus(false); retry(); };
      mine.onerror = function () { try { mine.close(); } catch (e) { /* ignore */ } };
    }
    function retry() { if (stopped || timer) return; timer = setTimeout(open, Math.min(4000, 300 + 500 * tries++)); }
    var api = {
      send: function (m) { if (ws && ws.readyState === 1) { ws.send(JSON.stringify(m)); return true; } return false; },
      stop: function () { stopped = true; if (timer) clearTimeout(timer); try { ws.close(); } catch (e) { /* ignore */ } }
    };
    open();
    setInterval(function () { api.send({ t: 'ping' }); }, 20000);
    setInterval(function () { try { fetch('/health').catch(function () {}); freshCheck(); } catch (e) { /* ignore */ } }, 4 * 60 * 1000);
    document.addEventListener('visibilitychange', function () {
      if (!document.hidden && !stopped && (!ws || ws.readyState > 1)) { if (timer) { clearTimeout(timer); timer = null; } tries = 0; open(); }
    });
    return api;
  };

  F.stayAwake = function () {
    var lock = null;
    function ask() {
      if (!navigator.wakeLock || document.hidden) return;
      try { navigator.wakeLock.request('screen').then(function (l) { lock = l; }).catch(function () {}); } catch (e) { /* not allowed here */ }
    }
    ask();
    document.addEventListener('visibilitychange', function () { if (!document.hidden) ask(); });
    document.addEventListener('click', function () { if (!lock) ask(); }, { passive: true });
  };

  F.fit = function (el, min) {
    el.style.fontSize = '';
    var size = parseFloat(getComputedStyle(el).fontSize), floor = min || size * 0.45, guard = 0;
    while ((el.scrollWidth > el.clientWidth + 1 || el.scrollHeight > el.clientHeight + 1) && size > floor && guard++ < 60) {
      size -= Math.max(1, size * 0.05);
      el.style.fontSize = size + 'px';
    }
  };

  var calm = window.matchMedia ? window.matchMedia('(prefers-reduced-motion: reduce)') : null;
  F.motionOK = function () { return !(calm && calm.matches); };
  F.anim = function (el, frames, opts) {
    if (!el || !el.animate || !F.motionOK()) return null;
    try { return el.animate(frames, opts); } catch (e) { return null; }
  };
  F.bump = function (el, scale) {
    return F.anim(el, [{ transform: 'scale(1)' }, { transform: 'scale(' + (scale || 1.2) + ')', offset: 0.4 }, { transform: 'scale(1)' }], { duration: 380, easing: 'cubic-bezier(.3, 1.3, .5, 1)' });
  };
  F.shake = function (el) {
    return F.anim(el, [0, -6, 12, -18, 18, -14, 12, -8, 4, 0].map(function (x) { return { transform: 'translateX(' + x + 'px)' }; }), { duration: 480, easing: 'ease-out' });
  };

  /* ---- redraw a block of HTML without throwing away what is already on screen ---- */
  function keyOf(n) { return n.nodeType === 1 ? (n.getAttribute('data-key') || n.id || null) : null; }
  function morphKids(from, to) {
    var want = {}, cur = from.firstChild, next = to.firstChild, n, k, hit, c, clear;
    function id(x) { var kk = keyOf(x); return kk ? x.nodeName + '|' + kk : null; }
    function drop(x) { if (x === cur) cur = cur.nextSibling; from.removeChild(x); }
    for (n = to.firstChild; n; n = n.nextSibling) if (id(n)) want[id(n)] = 1;
    while (next) {
      n = next; next = next.nextSibling;
      while (cur && id(cur) && !want[id(cur)]) drop(cur);
      k = id(n); hit = null;
      for (c = cur; c; c = c.nextSibling) if (k ? id(c) === k : (!id(c) && c.nodeName === n.nodeName)) { hit = c; break; }
      if (hit && hit !== cur) {
        clear = true;
        for (c = cur; c !== hit; c = c.nextSibling) if (id(c) && want[id(c)]) { clear = false; break; }
        if (clear) while (cur !== hit) drop(cur);
      }
      if (hit) { if (hit === cur) cur = cur.nextSibling; else from.insertBefore(hit, cur); morphNode(hit, n); }
      else from.insertBefore(n, cur);
    }
    while (cur) drop(cur);
  }
  function morphNode(a, b) {
    if (a.nodeType !== 1) { if (a.nodeValue !== b.nodeValue) a.nodeValue = b.nodeValue; return; }
    var i, at, name;
    for (i = a.attributes.length - 1; i >= 0; i--) { name = a.attributes[i].name; if (!b.hasAttribute(name) && name.indexOf('data-fx-') !== 0) a.removeAttribute(name); }
    for (i = 0; i < b.attributes.length; i++) { at = b.attributes[i]; if (a.getAttribute(at.name) !== at.value) a.setAttribute(at.name, at.value); }
    if (a.nodeName === 'INPUT' || a.nodeName === 'TEXTAREA' || a.nodeName === 'SELECT') {
      if (document.activeElement !== a) { var v = b.getAttribute('value') || ''; if (a.value !== v) a.value = v; }
      return;
    }
    if (a.hasAttribute('data-live') || a.hasAttribute('data-static')) return;
    morphKids(a, b);
  }
  F.morph = function (root, html) { var t = document.createElement('template'); t.innerHTML = html; morphKids(root, t.content); };

  F.pressFx = function () {
    var held = null, t0 = 0;
    function release() { var b = held; held = null; if (b) setTimeout(function () { b.removeAttribute('data-fx-press'); }, Math.max(0, 110 - (performance.now() - t0))); }
    document.addEventListener('pointerdown', function (e) {
      var b = e.target.closest ? e.target.closest('button, a.tvbtn, a.link, .tap') : null;
      if (!b || b.disabled) return;
      if (held && held !== b) held.removeAttribute('data-fx-press');
      held = b; t0 = performance.now();
      b.setAttribute('data-fx-press', '');
    }, { passive: true });
    ['pointerup', 'pointercancel', 'blur'].forEach(function (ev) { addEventListener(ev, release, { passive: true }); });
    document.addEventListener('touchstart', function () {}, { passive: true });
  };

  /* ---- dialogs styled like the game ---- */
  F.dialog = function (o) {
    return new Promise(function (resolve) {
      var back = document.createElement('div');
      back.className = 'dlg-back';
      var h = '<div class="dlg" role="dialog">' + (o.title ? '<h2>' + F.esc(o.title) + '</h2>' : '') + (o.text ? '<p>' + F.esc(o.text) + '</p>' : '') + (o.html || '');
      if (o.input) h += '<input class="dlg-in" maxlength="' + (o.input.maxlength || 40) + '" placeholder="' + F.esc(o.input.placeholder || '') + '" value="' + F.esc(o.input.value || '') + '">';
      if (o.textarea) h += '<textarea class="dlg-in dlg-ta" rows="' + (o.textarea.rows || 10) + '" placeholder="' + F.esc(o.textarea.placeholder || '') + '">' + F.esc(o.textarea.value || '') + '</textarea>';
      h += '<div class="dlg-row">' + (o.buttons || [{ label: 'OK', kind: 'pri', value: true }]).map(function (b, i) { return '<button class="dlg-btn ' + (b.kind || '') + '" data-i="' + i + '">' + F.esc(b.label) + '</button>'; }).join('') + '</div></div>';
      back.innerHTML = h;
      document.body.appendChild(back);
      var inp = back.querySelector('.dlg-in'), ta = back.querySelector('.dlg-ta');
      function done(v) { back.classList.add('out'); setTimeout(function () { back.remove(); }, 180); resolve(v); }
      back.addEventListener('click', function (e) {
        var b = e.target.closest('.dlg-btn');
        if (b) { var bt = (o.buttons || [{ value: true }])[Number(b.getAttribute('data-i'))]; done(inp ? { value: bt.value, text: ta ? ta.value : inp.value, name: ta && back.querySelector('.dlg-name') ? back.querySelector('.dlg-name').value : undefined } : bt.value); }
        else if (e.target === back && !o.input && !o.textarea) done(o.cancel === undefined ? false : o.cancel);
      });
      if (inp && !ta) { setTimeout(function () { inp.focus(); inp.select(); }, 60); inp.addEventListener('keydown', function (e) { if (e.key === 'Enter') { var pri = (o.buttons || []).findIndex(function (b) { return b.kind === 'pri'; }); done({ value: pri >= 0 ? o.buttons[pri].value : true, text: inp.value }); } }); }
      if (ta) setTimeout(function () { ta.focus(); }, 60);
      addEventListener('keydown', function esc(e) { if (e.key === 'Escape' && back.parentNode) { done(o.cancel === undefined ? false : o.cancel); removeEventListener('keydown', esc); } });
    });
  };
  F.confirm = function (title, text, okLabel, danger) {
    return F.dialog({ title: title, text: text, buttons: [{ label: okLabel || 'OK', kind: danger ? 'red' : 'pri', value: true }, { label: 'Cancel', kind: 'ghost', value: false }] });
  };

  /* ---- sound effects, synthesized so there are no audio files to load ---- */
  F.sfx = (function () {
    var ctx = null, muted = false, master = null;
    function ac() {
      if (!ctx) {
        var C = window.AudioContext || window.webkitAudioContext;
        if (C) { ctx = new C(); master = ctx.createGain(); master.gain.value = muted ? 0 : 1; master.connect(ctx.destination); }
      }
      if (ctx && ctx.state === 'suspended') ctx.resume();
      return ctx;
    }
    function tone(o) {
      var c = ac(); if (!c || muted) return;
      var t = c.currentTime + (o.t || 0), d = o.d || 0.3;
      var osc = c.createOscillator(), g = c.createGain();
      osc.type = o.type || 'sine';
      osc.frequency.setValueAtTime(o.f, t);
      if (o.f2) osc.frequency.exponentialRampToValueAtTime(o.f2, t + d);
      g.gain.setValueAtTime(0.0001, t);
      g.gain.exponentialRampToValueAtTime(o.g || 0.3, t + (o.a || 0.012));
      if (o.hold) g.gain.setValueAtTime(o.g || 0.3, t + d - 0.06);
      g.gain.exponentialRampToValueAtTime(0.0001, t + d);
      osc.connect(g); g.connect(master);
      osc.start(t); osc.stop(t + d + 0.05);
    }
    function noise(t, d, g, freq, q) {
      var c = ac(); if (!c || muted) return;
      var n = Math.floor(c.sampleRate * d), buf = c.createBuffer(1, n, c.sampleRate), data = buf.getChannelData(0);
      for (var i = 0; i < n; i++) data[i] = (Math.random() * 2 - 1) * (1 - i / n);
      var src = c.createBufferSource(), f = c.createBiquadFilter(), gn = c.createGain();
      src.buffer = buf; f.type = 'bandpass'; f.frequency.value = freq || 2500; f.Q.value = q || 1.2;
      gn.gain.value = g;
      src.connect(f); f.connect(gn); gn.connect(master);
      src.start(c.currentTime + (t || 0));
    }
    function bell(f, t, g) { tone({ f: f, t: t, d: 1.0, g: g }); tone({ f: f * 2, t: t, d: 0.6, g: g * 0.35 }); tone({ f: f * 3.01, t: t, d: 0.3, g: g * 0.15 }); }
    return {
      unlock: ac, ctx: ac,
      mute: function (v) { muted = v; if (master) master.gain.setTargetAtTime(v ? 0 : 1, ctx.currentTime, 0.03); },
      isMuted: function () { return muted; },
      tick: function () { tone({ f: 1000, type: 'square', d: 0.04, g: 0.08 }); },
      join: function () { tone({ f: 660, d: 0.09, g: 0.14 }); tone({ f: 990, t: 0.08, d: 0.2, g: 0.14 }); },
      ping: function () { tone({ f: 1760, type: 'sine', d: 0.1, g: 0.14 }); tone({ f: 2349, type: 'sine', t: 0.1, d: 0.25, g: 0.12 }); },
      tap: function () { tone({ f: 880, type: 'triangle', d: 0.06, g: 0.1 }); },
      // The cage turns: a rattle of balls.
      rattle: function () { for (var i = 0; i < 9; i++) noise(i * 0.07 + Math.random() * 0.02, 0.05, 0.35, 1800 + Math.random() * 1400, 2); },
      // A ball drops into the tray and the caller reads it.
      ball: function () { noise(0, 0.06, 0.6, 2600, 1.5); tone({ f: 1320, f2: 880, type: 'sine', t: 0.02, d: 0.16, g: 0.14 }); tone({ f: 660, type: 'triangle', t: 0.12, d: 0.22, g: 0.1 }); },
      // A dauber hits the card: a soft wet thump.
      daub: function () { noise(0, 0.05, 0.5, 700, 0.8); tone({ f: 420, f2: 180, type: 'sine', d: 0.09, g: 0.16 }); },
      nope: function () { tone({ f: 220, f2: 160, type: 'square', d: 0.12, g: 0.07 }); },
      // Somebody shouts BINGO: a drum roll builds while the card is checked.
      drumroll: function (secs) { var n = Math.floor((secs || 3) * 14); for (var i = 0; i < n; i++) noise(i / 14, 0.04, 0.35 + 0.4 * i / n, 260 + 60 * (i % 2), 0.9); },
      // The bingo is good: a marquee fanfare.
      bingo: function () {
        [523, 659, 784, 1047, 784, 1047, 1319].forEach(function (f, i) { tone({ f: f, type: 'triangle', t: i * 0.11, d: i === 6 ? 1.4 : 0.14, g: 0.22 }); });
        [262, 330, 392].forEach(function (f) { tone({ f: f, type: 'sawtooth', t: 0.66, d: 1.6, g: 0.05 }); });
        bell(2093, 0.8, 0.12); bell(2637, 1.0, 0.08);
      },
      // The bingo is bad: the hall groans.
      buzzer: function () { tone({ f: 120, type: 'square', d: 0.55, g: 0.16, hold: true }); tone({ f: 113, type: 'square', d: 0.55, g: 0.12, hold: true }); tone({ f: 60, type: 'sawtooth', t: 0.05, d: 0.5, g: 0.1, hold: true }); },
      share: function () { [659, 784, 988].forEach(function (f, i) { tone({ f: f, type: 'triangle', t: i * 0.09, d: 0.3, g: 0.14 }); }); },
      round: function () { [392, 523, 659].forEach(function (f, i) { tone({ f: f, type: 'triangle', t: i * 0.1, d: i === 2 ? 0.6 : 0.14, g: 0.16 }); }); },
      close: function () { tone({ f: 988, type: 'sine', d: 0.08, g: 0.1 }); tone({ f: 1319, type: 'sine', t: 0.09, d: 0.3, g: 0.1 }); },
      champion: function () {
        [523, 659, 784, 1047, 784, 1047, 1319, 1568].forEach(function (f, i) { tone({ f: f, type: 'triangle', t: i * 0.14, d: i === 7 ? 2.0 : 0.2, g: 0.2 }); });
        [262, 330, 392, 523].forEach(function (f) { tone({ f: f, type: 'sawtooth', t: 1.1, d: 2.2, g: 0.05 }); });
        bell(2093, 1.2, 0.12); bell(2637, 1.5, 0.08);
      },
      sad: function () { [392, 370, 349, 311].forEach(function (f, i) { tone({ f: f, type: 'triangle', t: i * 0.22, d: i === 3 ? 1.0 : 0.24, g: 0.1 }); }); },
      intro: function () { [[523, 0], [659, 0.18], [784, 0.36], [1047, 0.54]].forEach(function (n) { tone({ f: n[0], type: 'triangle', t: n[1], d: n[1] === 0.54 ? 1.2 : 0.2, g: 0.14 }); }); bell(2093, 0.7, 0.08); },
      pause: function () { tone({ f: 660, type: 'sine', d: 0.1, g: 0.1 }); tone({ f: 440, type: 'sine', t: 0.12, d: 0.25, g: 0.1 }); }
    };
  })();

  /* ---- the caller's voice (the TV only; needs nothing but the browser) ---- */
  F.voice = (function () {
    var on = true, ready = false, voice = null;
    function pickVoice() {
      if (!window.speechSynthesis) return;
      var vs = speechSynthesis.getVoices();
      if (!vs.length) return;
      var en = vs.filter(function (v) { return /^en/i.test(v.lang); });
      var pref = ['Google US English', 'Samantha', 'Microsoft Aria', 'Microsoft Zira', 'Daniel', 'Karen', 'Moira'];
      for (var i = 0; i < pref.length; i++) { var hit = en.filter(function (v) { return v.name.indexOf(pref[i]) >= 0; })[0]; if (hit) { voice = hit; break; } }
      if (!voice) voice = en[0] || vs[0];
      ready = true;
    }
    if (window.speechSynthesis) { pickVoice(); speechSynthesis.onvoiceschanged = pickVoice; }
    return {
      ok: function () { return !!window.speechSynthesis; },
      set: function (v) { on = v; if (!v && window.speechSynthesis) speechSynthesis.cancel(); },
      isOn: function () { return on; },
      say: function (text, rate) {
        if (!on || !window.speechSynthesis) return;
        try {
          if (!ready) pickVoice();
          speechSynthesis.cancel();
          var u = new SpeechSynthesisUtterance(text);
          if (voice) u.voice = voice;
          u.rate = rate || 0.92; u.pitch = 1.0; u.volume = 1;
          speechSynthesis.speak(u);
        } catch (e) { /* no voice here */ }
      }
    };
  })();
  // "B 12" read the way a caller reads it: the letter, then the number as digits ("one two") and as a number.
  F.callText = function (pool, id) {
    if (pool && pool.kind === 'custom') return B.LETTERS[B.colOf(pool, id)] + '. ' + B.labelOf(pool, id);
    var L = B.LETTERS[B.colOf(pool, id)];
    var digits = String(id).split('').join(' ');
    return L + '. ' + (id >= 10 ? digits + '. ' : '') + L + ' ' + id;
  };

  /* ---- pictures ---- */
  F.emo = function (e) { return '<span class="emo">' + F.esc(e || '❓') + '</span>'; };
  // A player as a coloured medallion with their face.
  F.med = function (p, cls) {
    var c = B.PALETTE[(p && p.color) || 0] || B.PALETTE[0];
    return '<span class="med' + (cls ? ' ' + cls : '') + '" style="--c1:' + c.c1 + ';--c2:' + c.c2 + '">' + F.emo(p ? p.face : '🙂') + '</span>';
  };
  F.colorOf = function (p) { return B.PALETTE[(p && p.color) || 0] || B.PALETTE[0]; };
  // A bingo ball: the letter and the number (or the item) on a glossy ball in its column colour.
  F.ball = function (pool, id, cls) {
    var c = B.colOf(pool, id), col = B.COLORS[c], custom = pool && pool.kind === 'custom';
    var label = custom ? B.labelOf(pool, id) : String(id);
    return '<span class="ball' + (cls ? ' ' + cls : '') + (custom ? ' word' : '') + '" style="--bc:' + col.bg + ';--bh:' + col.hi + ';--bi:' + col.ink + '"><span class="face"><i>' + B.LETTERS[c] + '</i><b>' + F.esc(label) + '</b></span></span>';
  };
  // A little 5×5 picture of a pattern.
  F.patternPic = function (pattern, cls) {
    var on = {}; (pattern.demo || []).forEach(function (s) { on[s] = 1; });
    var h = '';
    for (var s = 0; s < 25; s++) h += '<i class="' + (on[s] ? 'on' : '') + (s === 12 ? ' free' : '') + '"></i>';
    return '<span class="pat' + (cls ? ' ' + cls : '') + '">' + h + '</span>';
  };

  // The game's mark: a glossy ball with a star.
  var logoN = 0;
  F.logo = function () {
    var k = ++logoN;
    return '<svg viewBox="0 0 100 100" xmlns="http://www.w3.org/2000/svg"><defs><radialGradient id="fbg' + k + '" cx=".35" cy=".3" r=".75"><stop offset="0" stop-color="#ff8fb3"/><stop offset=".55" stop-color="#ff3d7f"/><stop offset="1" stop-color="#8a0f3f"/></radialGradient><radialGradient id="fbh' + k + '" cx=".5" cy=".5" r=".5"><stop offset="0" stop-color="#fff" stop-opacity=".95"/><stop offset="1" stop-color="#fff" stop-opacity="0"/></radialGradient></defs><circle cx="50" cy="50" r="47" fill="url(#fbg' + k + ')"/><circle cx="50" cy="50" r="30" fill="#fff6e8"/><text x="50" y="62" text-anchor="middle" font-family="Lilita One, Impact, sans-serif" font-size="34" fill="#8a0f3f">★</text><ellipse cx="34" cy="26" rx="16" ry="9" fill="url(#fbh' + k + ')" transform="rotate(-30 34 26)"/></svg>';
  };
  F.WORDS = '<span class="words">FRIEND BINGO</span>';

  /* ---- lists of your own: kept on the screen that wrote them, used in place of the numbers ---- */
  F.lists = function () { var l = F.store.get('fb.lists', []); return Array.isArray(l) ? l : []; };
  // Write a list, or edit one. Gives back the balls to use, or null if nothing changed.
  F.editList = function (existing) {
    return F.dialog({ title: existing ? 'Edit the list' : 'Write a list', text: 'One per line, at least ' + B.MIN_CUSTOM + ' and up to ' + B.MAX_CUSTOM + '. The first fifth become the B column, the next the I, and so on.', html: '<input class="dlg-in dlg-name" maxlength="30" placeholder="Name this list" value="' + F.esc(existing ? existing.name : '') + '">', textarea: { rows: 10, placeholder: 'Someone spills a drink\nChino is late\nRoman tells the hiking story\n…', value: existing ? existing.items.join('\n') : '' }, buttons: [{ label: 'Save & use', kind: 'pri', value: true }].concat(existing ? [{ label: 'Delete', kind: 'red', value: 'del' }] : []).concat([{ label: 'Cancel', kind: 'ghost', value: false }]) })
      .then(function (r) {
        if (!r || !r.value) return null;
        var ls = F.lists();
        if (r.value === 'del') { F.store.set('fb.lists', ls.filter(function (l) { return l.name !== existing.name; })); return { kind: 'classic' }; }
        var seen = {}, items = String(r.text || '').split('\n').map(function (x) { return x.trim(); }).filter(function (x) { var k = x.toLowerCase(); if (!x || seen[k]) return false; seen[k] = 1; return true; }).slice(0, B.MAX_CUSTOM);
        var name = String(r.name || '').trim() || 'My list';
        if (items.length < B.MIN_CUSTOM) { F.dialog({ title: 'A few more', text: 'That’s ' + items.length + '. A list needs at least ' + B.MIN_CUSTOM + ' things so every card can be different. Nothing was saved.' }); return null; }
        ls = ls.filter(function (l) { return l.name !== name && !(existing && l.name === existing.name); });
        ls.unshift({ name: name, items: items });
        F.store.set('fb.lists', ls.slice(0, 12));
        return { kind: 'custom', name: name, items: items };
      });
  };

  /* ---- the recap: how close everyone was, ball by ball ---- */
  function nameIn(s, id) { var p = s.players.filter(function (x) { return x.id === id; })[0]; return p ? p.name : '?'; }
  function lastOf(row) { return row[row.length - 1]; }
  // The rounds worth showing, and the closest of them: the one where a loser was nearest at the end.
  F.recapRounds = function (s) { return ((s.game && s.game.trail) || []).filter(function (t) { return Object.keys(t.by).some(function (id) { return t.by[id].length > 2; }); }); };
  F.closestRound = function (s) {
    var best = null, score = 99;
    F.recapRounds(s).forEach(function (t) {
      var near = Math.min.apply(null, [90].concat(Object.keys(t.by).filter(function (id) { return t.winners.indexOf(id) < 0 && lastOf(t.by[id]) != null; }).map(function (id) { return lastOf(t.by[id]); }))) + (t.winners.length ? 0 : 50);
      if (near <= score) { score = near; best = t; }
    });
    return best;
  };
  F.recapText = function (s, t) {
    var n = Math.max.apply(null, Object.keys(t.by).map(function (id) { return t.by[id].length - 1; })), names = function (ids) { var l = ids.map(function (id) { return nameIn(s, id); }), z = l.pop(); return l.length ? l.join(', ') + ' and ' + z : z; };
    var out = [t.winners.length ? names(t.winners) + (t.winners.length > 1 ? ' shared it' : ' took it') + ' on ball ' + n : 'Nobody shouted in ' + F.plural(n, 'ball')];
    var rest = Object.keys(t.by).filter(function (id) { return t.winners.indexOf(id) < 0; });
    var late = rest.filter(function (id) { return t.by[id].indexOf(0) === n; });
    rest.forEach(function (id) { var k = t.by[id].indexOf(0); if (k >= 0 && k < n) out.push(nameIn(s, id) + ' had it on ball ' + k + ' and never shouted'); });
    if (late.length) out.push(names(late) + ' had it on the last ball too, but didn’t shout');
    var one = rest.filter(function (id) { return lastOf(t.by[id]) === 1; });
    if (one.length) out.push(names(one) + (one.length > 1 ? ' were' : ' was') + ' one square away');
    return out.join('. ') + '.';
  };
  // Squares to go on everyone's best card after each ball. w and h are the drawing's size, k scales the lettering.
  F.recapChart = function (s, t, w, h, k) {
    var ids = s.game.order.filter(function (id) { return t.by[id] && lastOf(t.by[id]) != null; });
    var n1 = Math.max.apply(null, ids.map(function (id) { return t.by[id].length - 1; })), top = Math.max.apply(null, ids.map(function (id) { return Math.max.apply(null, t.by[id].filter(function (v) { return v != null; })); }));
    if (!ids.length || n1 < 2) return '';
    var L = 30 * k, R = 98 * k, T = 12 * k, Bm = 26 * k, X = function (n) { return L + (w - L - R) * n / n1; }, Y = function (v) { return h - Bm - (h - T - Bm) * v / top; };
    var o = '<svg class="trail" viewBox="0 0 ' + w + ' ' + h + '" data-l="' + L + '" data-r="' + (w - R) + '" role="img" aria-label="Squares to go for each player, ball by ball" font-family="Nunito, sans-serif" font-weight="700" font-size="' + 12.5 * k + '">';
    [0, Math.round(top / 2), top].forEach(function (v) { o += '<path d="M' + L + ' ' + Y(v) + ' H' + (w - R) + '" stroke="' + (v ? '#ffffff' : '#ffcc33') + '" stroke-opacity="' + (v ? .14 : .8) + '" stroke-width="' + k + '"/><text x="' + (L - 8 * k) + '" y="' + (Y(v) + 4 * k) + '" text-anchor="end" fill="' + (v ? '#c9cdf2' : '#ffcc33') + '">' + v + '</text>'; });
    o += '<text x="' + L + '" y="' + (h - 6 * k) + '" fill="#c9cdf2">The deal</text><text x="' + (w - R) + '" y="' + (h - 6 * k) + '" text-anchor="end" fill="#c9cdf2">Ball ' + n1 + '</text>';
    var ends = ids.map(function (id, i) {
      var row = t.by[id], c = F.colorOf(s.players.filter(function (p) { return p.id === id; })[0]).c1, won = t.winners.indexOf(id) >= 0, nudge = (i - (ids.length - 1) / 2) * 1.5 * k, d = '', on = false;   // so equal lines sit side by side
      row.forEach(function (v, n) { if (v == null) return; d += (on ? 'H' + X(n).toFixed(1) + 'V' : 'M' + X(n).toFixed(1) + ' ') + (Y(v) + nudge).toFixed(1); on = true; });
      o += '<path d="' + d + '" fill="none" stroke="' + c + '" stroke-width="' + (won ? 3.4 : 2) * k + '" stroke-linejoin="round"' + (won ? '' : ' stroke-opacity=".85"') + '/><circle cx="' + X(row.length - 1) + '" cy="' + (Y(lastOf(row)) + nudge) + '" r="' + (won ? 5.5 : 4) * k + '" fill="' + c + '" stroke="' + (won ? '#fff' : '#0a0d2b') + '" stroke-width="' + 1.5 * k + '"/>';
      return { y: Y(lastOf(row)) + nudge, c: c, name: nameIn(s, id) };
    }).sort(function (a, b) { return a.y - b.y; });
    // Names that would sit on top of each other are nudged apart, then back up off the bottom.
    var gap = Math.min(15 * k, (h - T - Bm) / ends.length), i;
    for (i = 1; i < ends.length; i++) ends[i].y = Math.max(ends[i].y, ends[i - 1].y + gap);
    for (i = ends.length - 1; i >= 0; i--) ends[i].y = Math.min(ends[i].y, i === ends.length - 1 ? h - Bm : ends[i + 1].y - gap);
    ends.forEach(function (e) { o += '<circle cx="' + (w - R + 15 * k) + '" cy="' + e.y + '" r="' + 4 * k + '" fill="' + e.c + '"/><text x="' + (w - R + 23 * k) + '" y="' + (e.y + 4.3 * k) + '" fill="#fff">' + F.esc(e.name.length > 9 ? e.name.slice(0, 8) + '…' : e.name) + '</text>'; });
    return o + '<path class="at" d="" stroke="#fff" stroke-width="' + k + '" stroke-dasharray="' + 3 * k + ' ' + 3 * k + '"/></svg>';
  };

  F.LOGO = F.logo();
})();

/* ---- Game Night: back to the hub ----
   The same block is at the end of common.js in every game on Game Night, so the way back looks
   and works the same everywhere. On a phone the house button sits in the game's own top bar
   when there is one (GN.dock), otherwise in a corner. On the TV it is a small "Game Night" tab at
   the top that fades out until someone moves the mouse. If this page is in a room, it asks first.
   The only line that differs between games is GN below. */
(function () {
  'use strict';
  var HUB = 'https://friendgamenight.onrender.com/';
  var GN = { phone: 'top-left', tv: 'top-center', dock: '.view.on .bar-l', before: '', cls: '' };
  // phone/tv: top-left, top-center, top-right, bottom-left… for the loose button.
  // dock: selectors (comma = try in order) for a bar on the phone page to sit in; before: put it
  // in front of this child (else first); cls: the game's own small round button class.
  if (window.__gnHome) return;
  window.__gnHome = true;

  // Know whether this page is in a room: any live connection means leaving needs a yes.
  var socks = [];
  var Native = window.WebSocket;
  if (Native) {
    var Wrapped = function (url, protocols) {
      var s = protocols === undefined ? new Native(url) : new Native(url, protocols);
      socks.push(s);
      return s;
    };
    Wrapped.prototype = Native.prototype;
    ['CONNECTING', 'OPEN', 'CLOSING', 'CLOSED'].forEach(function (k) { Wrapped[k] = Native[k]; });
    window.WebSocket = Wrapped;
  }
  function inRoom() {
    socks = socks.filter(function (s) { return s.readyState === 0 || s.readyState === 1; });
    return socks.length > 0;
  }

  function start() {
    if (!document.body || document.getElementById('gn-home')) return;
    var tv = /^\/tv(\.html)?\/?$/.test(location.pathname);
    var pos = (tv ? GN.tv : GN.phone) || 'top-left';
    var v = pos.split('-');
    var side = v[1] === 'center' ? 'left:50%;margin-left:-58px' : v[1] + ':calc(10px + env(safe-area-inset-' + v[1] + ',0px))';

    var css = document.createElement('style');
    css.textContent =
      '#gn-home{position:fixed;' + v[0] + ':calc(10px + env(safe-area-inset-' + v[0] + ',0px));' + side + ';' +
      'z-index:45;display:flex;align-items:center;gap:7px;height:36px;min-width:36px;padding:0 9px;box-sizing:border-box;margin:0;' +
      'border:1px solid rgba(255,255,255,.28);border-radius:999px;background:rgba(7,11,36,.62);color:#fff;cursor:pointer;' +
      'font:700 13px/1 system-ui,-apple-system,"Segoe UI",Roboto,sans-serif;letter-spacing:.01em;-webkit-tap-highlight-color:transparent;' +
      'backdrop-filter:blur(6px);-webkit-backdrop-filter:blur(6px);box-shadow:0 2px 10px rgba(0,0,0,.3);opacity:.8;transition:opacity .35s,transform .15s}' +
      '#gn-home:hover,#gn-home:focus-visible{opacity:1}#gn-home:active{transform:scale(.94)}' +
      '#gn-home:focus-visible{outline:2px solid #F7C948;outline-offset:2px}' +
      '#gn-home svg{width:18px;height:18px;flex:none;display:block}' +
      '#gn-home span{display:none;white-space:nowrap}' +
      '#gn-home.gn-tv{height:40px;padding:0 14px 0 11px;font-size:15px}#gn-home.gn-tv span{display:inline}' +
      '#gn-home.gn-tv.gn-rest{opacity:0;pointer-events:none}#gn-home.gn-off{display:none}' +
      '#gn-dock{flex:none;cursor:pointer;-webkit-tap-highlight-color:transparent;padding:0;vertical-align:middle}' +
      '#gn-dock.gn-plain{display:inline-flex;align-items:center;justify-content:center;width:30px;height:30px;margin:0 8px 0 0;border-radius:50%;' +
      'border:1px solid rgba(255,255,255,.3);background:rgba(255,255,255,.1);color:inherit}' +
      '#gn-dock svg{width:1.15em;height:1.15em;display:block;margin:auto}#gn-dock.gn-plain svg{width:17px;height:17px}' +
      '#gn-dock:focus-visible{outline:2px solid #F7C948;outline-offset:2px}' +
      '#gn-sheet{position:fixed;inset:0;z-index:2147483000;display:flex;align-items:center;justify-content:center;padding:20px;' +
      'background:rgba(4,6,20,.72);backdrop-filter:blur(4px);-webkit-backdrop-filter:blur(4px);animation:gnIn .18s ease-out;' +
      'font:16px/1.4 system-ui,-apple-system,"Segoe UI",Roboto,sans-serif}' +
      '#gn-sheet .gn-box{width:100%;max-width:340px;background:#0E1542;color:#fff;border:2px solid #2B3784;border-radius:18px;padding:22px 20px 18px;' +
      'text-align:center;box-shadow:0 20px 60px rgba(0,0,0,.55)}' +
      '#gn-sheet h2{margin:0 0 8px;font-size:20px;font-weight:800;color:#fff;letter-spacing:0;text-transform:none}' +
      '#gn-sheet p{margin:0 0 18px;font-size:15px;color:#C9CFF2}' +
      '#gn-sheet button{display:block;width:100%;margin:0 0 10px;padding:13px 16px;border-radius:12px;font-family:inherit;font-size:16px;font-weight:800;line-height:1.2;cursor:pointer;' +
      'letter-spacing:0;text-transform:none;-webkit-tap-highlight-color:transparent}' +
      '#gn-sheet .gn-go{background:#F7C948;color:#070B24;border:0;box-shadow:0 3px 0 #B8901E}' +
      '#gn-sheet .gn-stay{background:transparent;color:#fff;border:1px solid #2B3784;margin:0}' +
      '#gn-sheet button:focus-visible{outline:2px solid #fff;outline-offset:2px}' +
      '@keyframes gnIn{from{opacity:0}to{opacity:1}}' +
      '@media print{#gn-home,#gn-sheet{display:none}}';
    document.head.appendChild(css);

    var btn = document.createElement('button');
    btn.type = 'button';
    btn.id = 'gn-home';
    if (tv) btn.className = 'gn-tv';
    btn.setAttribute('aria-label', 'Back to Game Night');
    btn.title = 'Back to Game Night to switch games';
    btn.innerHTML = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">' +
      '<path d="M3 11.2 12 4l9 7.2"/><path d="M5.5 9.6V20h4.8v-5.6h3.4V20h4.8V9.6"/></svg><span>Game Night</span>';
    document.body.appendChild(btn);

    // On the TV the button rests out of sight and comes back when the mouse moves.
    if (tv) {
      var rest = null;
      var wake = function () {
        btn.classList.remove('gn-rest');
        clearTimeout(rest);
        rest = setTimeout(function () { if (document.activeElement !== btn) btn.classList.add('gn-rest'); }, 4000);
      };
      ['mousemove', 'mousedown', 'touchstart', 'keydown'].forEach(function (e) { window.addEventListener(e, wake, { passive: true }); });
      btn.addEventListener('blur', wake);
      wake();
      clearTimeout(rest);
      rest = setTimeout(function () { btn.classList.add('gn-rest'); }, 8000);
    }

    // Phone: sit in the game's own top bar while one is on screen. Games redraw their bars, so
    // keep putting it back; the loose corner button shows only when there is no bar to sit in.
    var HOUSE = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">' +
      '<path d="M3 11.2 12 4l9 7.2"/><path d="M5.5 9.6V20h4.8v-5.6h3.4V20h4.8V9.6"/></svg>';
    if (!tv && GN.dock) {
      var dock = document.createElement('button');
      dock.type = 'button';
      dock.id = 'gn-dock';
      dock.className = GN.cls || 'gn-plain';
      dock.setAttribute('aria-label', 'Back to Game Night');
      dock.title = 'Back to Game Night to switch games';
      dock.innerHTML = HOUSE;
      dock.addEventListener('click', press);
      var seen = function (el) { return !!(el && el.offsetParent !== null); };
      var place = function () {
        var sels = GN.dock.split(','), host = null, i, list, j;
        for (i = 0; i < sels.length && !host; i++) {
          list = document.querySelectorAll(sels[i]);
          for (j = 0; j < list.length; j++) if (seen(list[j])) { host = list[j]; break; }
        }
        if (host) {
          var ref = GN.before ? host.querySelector(':scope > ' + GN.before) : host.firstChild;
          if (dock.parentNode !== host || (ref && dock.nextSibling !== ref && ref !== dock)) host.insertBefore(dock, ref || null);
        } else if (dock.parentNode) dock.parentNode.removeChild(dock);
        var on = seen(dock);
        if (btn.classList.contains('gn-off') !== on) btn.classList.toggle('gn-off', on);
      };
      new MutationObserver(place).observe(document.body, { childList: true, subtree: true, attributes: true, attributeFilter: ['class', 'hidden'] });
      place();
    }

    function go() {
      try { window.location.replace(HUB); } catch (e) { window.location.href = HUB; }
    }

    function ask() {
      if (document.getElementById('gn-sheet')) return;
      var back = document.activeElement;
      var wrap = document.createElement('div');
      wrap.id = 'gn-sheet';
      wrap.setAttribute('role', 'dialog');
      wrap.setAttribute('aria-modal', 'true');
      wrap.setAttribute('aria-labelledby', 'gn-head');
      wrap.innerHTML = '<div class="gn-box"><h2 id="gn-head">Switch games?</h2><p>' +
        (tv ? 'This screen goes back to Game Night. Anyone still playing loses the big screen for this game.'
            : 'This phone leaves the game and goes back to Game Night. Everyone else keeps playing.') +
        '</p><button type="button" class="gn-go">Back to Game Night</button><button type="button" class="gn-stay">Stay in this game</button></div>';
      function close() {
        document.removeEventListener('keydown', key, true);
        if (wrap.parentNode) wrap.parentNode.removeChild(wrap);
        if (back && back.focus) try { back.focus(); } catch (e) { /* gone */ }
      }
      function key(e) {
        if (e.key === 'Escape') { e.preventDefault(); e.stopPropagation(); close(); }
        else if (e.key === 'Tab') {
          var b = wrap.querySelectorAll('button'), first = b[0], last = b[b.length - 1];
          if (e.shiftKey && document.activeElement === first) { e.preventDefault(); last.focus(); }
          else if (!e.shiftKey && document.activeElement === last) { e.preventDefault(); first.focus(); }
        }
        e.stopPropagation();
      }
      wrap.querySelector('.gn-go').onclick = go;
      wrap.querySelector('.gn-stay').onclick = close;
      wrap.addEventListener('click', function (e) { if (e.target === wrap) close(); });
      ['pointerdown', 'touchstart', 'mousedown', 'keyup', 'keypress'].forEach(function (t) {
        wrap.addEventListener(t, function (e) { e.stopPropagation(); });
      });
      document.addEventListener('keydown', key, true);
      document.body.appendChild(wrap);
      wrap.querySelector('.gn-stay').focus();
    }

    function press(e) {
      e.preventDefault();
      e.stopPropagation();
      if (inRoom()) ask(); else go();
    }
    btn.addEventListener('click', press);
  }

  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', start);
  else start();
})();

/* ---- Game Night profiles (same block in every game; master copy in the Game-Night repo, profiles/gnp-block.js) ----
   Lets a phone play as a Game Night profile so the game's result is saved to that person's stats.
   - The hub hands the profile over in the address (#gnp=...); it is kept on this phone.
   - Guest is the default. A switch appears wherever the page has <div class="gnp-slot"></div>
     (the join screen). The choice is remembered on this phone.
   - The page adds GNP.token() to its join messages; '' means guest.
   - An input with data-gnp-name gets the profile's name when the player picks their profile. */
(function () {
  'use strict';
  if (window.GNP) return;
  var HUB = 'https://friendgamenight.onrender.com';
  var KEY = 'gn-profile', USE = 'gn-profile-use';
  function get(k) { try { return localStorage.getItem(k); } catch (e) { return null; } }
  function put(k, v) { try { if (v == null) localStorage.removeItem(k); else localStorage.setItem(k, v); } catch (e) { /* private mode */ } }
  function read() {
    try {
      var p = JSON.parse(get(KEY) || 'null');
      return p && /^[0-9a-f]{32,64}$/.test(p.token || '') ? { token: p.token, name: String(p.name || '').slice(0, 16), emoji: String(p.emoji || '🙂').slice(0, 8) } : null;
    } catch (e) { return null; }
  }
  // The hub sends #gnp=<base64 of {"token","name","emoji"}> (or #gnp=out to sign out here).
  (function fromHash() {
    var m = /(?:^#|&)gnp=([^&]*)/.exec(location.hash || '');
    if (!m) return;
    if (m[1] === 'out') { put(KEY, null); put(USE, null); }
    else {
      try {
        var b = m[1].replace(/-/g, '+').replace(/_/g, '/');
        var p = JSON.parse(decodeURIComponent(escape(atob(b))));
        if (p && /^[0-9a-f]{32,64}$/.test(p.token || '')) {
          put(KEY, JSON.stringify({ token: p.token, name: p.name, emoji: p.emoji }));
          if (p.use) put(USE, '1');   // came back from signing in on the hub to play as themselves
        }
      } catch (e) { /* bad link: ignore */ }
    }
    var rest = (location.hash || '').replace(/^#/, '').split('&').filter(function (s) { return !/^gnp=/.test(s); }).join('&');
    try { history.replaceState(history.state, '', location.pathname + location.search + (rest ? '#' + rest : '')); } catch (e) { /* old browser */ }
  })();

  var GNP = window.GNP = {
    profile: read,
    using: function () { return !!read() && get(USE) === '1'; },
    token: function () { var p = read(); return p && get(USE) === '1' ? p.token : ''; },
    use: function (on) { put(USE, on ? '1' : '0'); paint(); },
    signInLink: function () { return HUB + '/#profile=' + encodeURIComponent(location.origin + location.pathname + location.search); }
  };

  var css = '.gnp{margin:12px auto 4px;max-width:340px;text-align:center;font:inherit;font-size:14px;line-height:1.3}' +
    '.gnp-seg{display:flex;gap:0;border-radius:999px;padding:3px;background:rgba(127,127,127,.18);border:1px solid rgba(127,127,127,.35)}' +
    '.gnp-seg button{flex:1;min-width:0;border:0;border-radius:999px;padding:9px 10px;background:transparent;color:inherit;font:inherit;font-weight:700;cursor:pointer;white-space:nowrap;overflow:hidden;text-overflow:ellipsis;opacity:.75}' +
    '.gnp-seg button[aria-pressed="true"]{background:rgba(255,255,255,.92);color:#111;opacity:1;box-shadow:0 1px 3px rgba(0,0,0,.25)}' +
    '.gnp-note{margin-top:6px;opacity:.7;font-size:12.5px}.gnp a{color:inherit;opacity:.8;text-decoration:underline;text-underline-offset:2px}';
  function addCss() {
    if (document.getElementById('gnp-css')) return;
    var s = document.createElement('style'); s.id = 'gnp-css'; s.textContent = css;
    (document.head || document.documentElement).appendChild(s);
  }
  function esc(s) { return String(s).replace(/[&<>"]/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]; }); }

  function fill(slot) {
    var p = read(), using = GNP.using(), html;
    if (!p) {
      html = '<div class="gnp-note"><a href="' + esc(GNP.signInLink()) + '">Track your stats with a Game Night profile</a></div>';
    } else {
      html = '<div class="gnp-seg" role="group" aria-label="Play as">' +
        '<button type="button" data-gnp="0" aria-pressed="' + !using + '">Guest</button>' +
        '<button type="button" data-gnp="1" aria-pressed="' + using + '">' + esc(p.emoji + ' ' + p.name) + '</button></div>' +
        '<div class="gnp-note">' + (using ? 'This game will be saved to your stats.' : 'Guest games aren\u2019t saved. Pick your profile to save stats.') + '</div>';
    }
    var key = (p ? p.token.slice(0, 6) + using : 'none');
    if (slot.getAttribute('data-gnp-key') === key) return;
    slot.setAttribute('data-gnp-key', key);
    if (slot.classList) slot.classList.add('gnp');
    slot.innerHTML = html;
    var bs = slot.querySelectorAll('button[data-gnp]');
    for (var i = 0; i < bs.length; i++) bs[i].onclick = function (e) {
      e.preventDefault();
      var on = this.getAttribute('data-gnp') === '1', prof = read();
      GNP.use(on);
      var ins = document.querySelectorAll('input[data-gnp-name]'), input = ins[ins.length - 1];
      if (input && prof) {
        if (on && (!input.value || input.value === input.getAttribute('data-gnp-was'))) { input.value = prof.name.slice(0, input.maxLength > 0 ? input.maxLength : 16); input.setAttribute('data-gnp-was', input.value); try { input.dispatchEvent(new Event('input', { bubbles: true })); } catch (e2) { /* old browser */ } }
      }
    };
  }
  function paint() {
    var slots = document.querySelectorAll('.gnp-slot');
    if (!slots.length) return;
    addCss();
    for (var i = 0; i < slots.length; i++) fill(slots[i]);
  }
  GNP.paint = paint;
  function start() {
    paint();
    if (window.MutationObserver) new MutationObserver(function () { paint(); }).observe(document.body, { childList: true, subtree: true });
  }
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', start); else start();
  window.addEventListener('storage', function (e) { if (e.key === KEY || e.key === USE) { var s = document.querySelectorAll('.gnp-slot'); for (var i = 0; i < s.length; i++) s[i].removeAttribute('data-gnp-key'); paint(); } });
})();
