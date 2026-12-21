/* ==========================================================================
   Gift basket — a reward game shown on transaction success pages.
   Two games: a toy-style 3D Ethiopian gift box (tap it 3 times, it may
   upgrade Common -> Rare -> Epic, then tap to open) and a woven spin wheel.
   Both end in the same reward pop-up: the prize pops out, bursts into
   sparkles and a reward card flips in. While a campaign runs (CAMPAIGN), the
   success page shows a festive banner instead of the plain card.

   The prize is drawn BEFORE the animation (in production: on the server),
   from a weighted prize table; the basket only reveals it.

   Use:  GIFT.card({ ref })  → HTML for the success page
         GIFT.bind(root)     → wires the card's button
   Demo: ?gift=<prize id|none> forces a prize, ?gift=reset clears today's plays.
   ========================================================================== */
var GIFT = (function () {
  var KEY = 'gift_state_v1', DAILY = 3;

  /* Prize table: weight = relative chance. In production this lives on the
     server with stock and budget caps per prize. */
  var PRIZES = [
    { id: 'air10', amt: '10', unit: 'ETB', label: 'Airtime', kind: 'airtime', weight: 22, title: '10 ETB airtime', sub: 'Added to your M-PESA line.' },
    { id: 'air25', amt: '25', unit: 'ETB', label: 'Airtime', kind: 'airtime', weight: 8, title: '25 ETB airtime', sub: 'Added to your M-PESA line.' },
    { id: 'data', amt: '100', unit: 'MB', label: 'Data bundle', kind: 'data', weight: 14, title: '100 MB data bundle', win: 'a 100 MB data bundle', sub: 'Valid for 7 days on your M-PESA line.' },
    { id: 'cash20', amt: '20', unit: 'ETB', label: 'Cashback', kind: 'cash', weight: 8, title: '20 ETB cashback', sub: 'Paid into your working account.' },
    { id: 'cash100', amt: '100', unit: 'ETB', label: 'Cashback', kind: 'cash', weight: 2, title: '100 ETB cashback', sub: 'Paid into your working account.' },
    { id: 'ticket', amt: '1', unit: 'TICKET', label: 'Monday 100,000 ETB draw', kind: 'ticket', weight: 14, title: 'Monday draw ticket', win: 'a Monday draw ticket', sub: 'You are in Monday\u2019s 100,000 ETB draw.' },
    { id: 'points', amt: '50', unit: 'PTS', label: 'Loyalty points', kind: 'points', weight: 12, title: '50 loyalty points', sub: 'Added to your loyalty balance.' },
    { id: 'fee', amt: 'FREE', unit: '', label: 'Next transaction fee', kind: 'fee', weight: 4, title: 'Free next transaction', win: 'a free next transaction', sub: 'Your next transaction fee is on us.' },
    { id: 'none', kind: 'none', weight: 22, title: 'Not this time', sub: 'Every transaction is a new chance. Keep going!' }
  ];

  /* ---------- state ---------- */
  function today() { var d = new Date(); return d.getFullYear() + '-' + (d.getMonth() + 1) + '-' + d.getDate(); }
  function load() {
    var s = null;
    try { s = JSON.parse(sessionStorage.getItem(KEY) || 'null'); } catch (e) {}
    if (!s) s = { day: today(), plays: 0, played: {}, history: [] };
    if (s.day !== today()) { s.day = today(); s.plays = 0; }
    return s;
  }
  function save(s) { try { sessionStorage.setItem(KEY, JSON.stringify(s)); } catch (e) {} }
  var demo = new URLSearchParams(location.search).get('gift');
  if (demo === 'reset') { try { sessionStorage.removeItem(KEY); } catch (e) {} demo = null; }

  function draw() {
    var forced = demo && PRIZES.filter(function (p) { return p.id === demo; })[0];
    if (forced) return forced;
    var total = PRIZES.reduce(function (t, p) { return t + p.weight; }, 0), r = Math.random() * total;
    for (var i = 0; i < PRIZES.length; i++) { r -= PRIZES[i].weight; if (r < 0) return PRIZES[i]; }
    return PRIZES[PRIZES.length - 1];
  }
  function prize(id) { return PRIZES.filter(function (p) { return p.id === id; })[0]; }
  function ticketCode() { return 'MW-' + (10000 + Math.floor(Math.random() * 89999)); }

  /* ---------- the 3D gift box ----------
     A toy-style 3D take on a round Ethiopian basket box: woven body with a
     tibeb band, a gold clasp, a lid with a satin bow. All colours come from
     CSS variables, so the box can upgrade Common -> Rare -> Epic as it is
     tapped. The prize decides how far it goes. */
  var TIERS = {
    common: { label: 'COMMON', v: '--b1:#ff8a78;--b2:#e2332f;--b3:#9a1712;--l1:#ff7a64;--l2:#d4231f;--l3:#7e110e;--r1:#5ff0a0;--r2:#1fa856;--r3:#0b6531;--a1:#ffffff;--a2:#e2332f;--m1:#ffe9a0;--m2:#e2a72a' },
    rare: { label: 'RARE', v: '--b1:#7fe3a8;--b2:#1fa856;--b3:#0b5a2c;--l1:#8af0b4;--l2:#1b9a4c;--l3:#0b5a2c;--r1:#ff8f8f;--r2:#e2332f;--r3:#8e1714;--a1:#ffffff;--a2:#1b9a4c;--m1:#fff0a8;--m2:#e0a020' },
    epic: { label: 'EPIC', v: '--b1:#fff7cf;--b2:#f7c43a;--b3:#b07a0a;--l1:#ffe48a;--l2:#f2a91c;--l3:#9a6406;--r1:#ff8f8f;--r2:#e2332f;--r3:#8e1714;--a1:#c8211c;--a2:#fff3c4;--m1:#ffffff;--m2:#f2b51f' }
  };
  function tierOf(pz) { return pz.kind === 'cash' ? 'epic' : (pz.kind === 'none' || pz.kind === 'points') ? 'common' : 'rare'; }
  function zig(top, bot, rx, ry, cx, step, x0, x1) {
    var s = '';
    function c(x) { var t = (x - cx) / rx; return ry * Math.sqrt(Math.max(0, 1 - t * t)); }
    for (var x = x0; x + step <= x1 + .1; x += step) {
      var m = x + step / 2, e = x + step;
      s += 'M' + x.toFixed(1) + ' ' + (bot + c(x) - 1).toFixed(1) + 'L' + m.toFixed(1) + ' ' + (top + c(m) + 1).toFixed(1) + 'L' + e.toFixed(1) + ' ' + (bot + c(e) - 1).toFixed(1) + 'Z';
    }
    return s;
  }
  function box3d(tier) {
    var p = 'tb' + (++uid), st = function (v) { return ' style="stop-color:var(' + v + ')"'; };
    var coils = '';
    for (var k = 0; k < 5; k++) coils += '<path d="M42 ' + (116 + k * 13) + 'A79 22 0 0 0 198 ' + (116 + k * 13) + '"/>';
    return '<span class="tb" style="' + TIERS[tier || 'common'].v + '"><svg viewBox="0 0 240 230" aria-hidden="true"><defs>' +
        '<linearGradient id="' + p + 'b" x1="0" x2="1"><stop offset="0"' + st('--b3') + '/><stop offset=".16"' + st('--b2') + '/><stop offset=".38"' + st('--b1') + '/><stop offset=".62"' + st('--b2') + '/><stop offset="1"' + st('--b3') + '/></linearGradient>' +
        '<linearGradient id="' + p + 's" x1="0" x2="1"><stop offset="0"' + st('--l3') + '/><stop offset=".2"' + st('--l2') + '/><stop offset=".42"' + st('--l1') + '/><stop offset=".66"' + st('--l2') + '/><stop offset="1"' + st('--l3') + '/></linearGradient>' +
        '<radialGradient id="' + p + 't" cx=".38" cy=".3" r=".9"><stop offset="0"' + st('--l1') + '/><stop offset=".6"' + st('--l2') + '/><stop offset="1"' + st('--l3') + '/></radialGradient>' +
        '<linearGradient id="' + p + 'r" x1="0" y1="0" x2="1" y2="1"><stop offset="0"' + st('--r3') + '/><stop offset=".4"' + st('--r2') + '/><stop offset=".55"' + st('--r1') + '/><stop offset=".7"' + st('--r2') + '/><stop offset="1"' + st('--r3') + '/></linearGradient>' +
        '<linearGradient id="' + p + 'm" x1="0" y1="0" x2="0" y2="1"><stop offset="0"' + st('--m1') + '/><stop offset="1"' + st('--m2') + '/></linearGradient>' +
        '<radialGradient id="' + p + 'g" cx=".5" cy=".6" r=".6"><stop offset="0" stop-color="#fffbe6"/><stop offset=".5" stop-color="#ffd659"/><stop offset="1" stop-color="#ff9f1a" stop-opacity="0"/></radialGradient>' +
      '</defs>' +
      '<ellipse class="tb-shadow" cx="120" cy="206" rx="86" ry="13" fill="#3b1a08" opacity=".18"/>' +
      '<g class="tb-box">' +
        /* body */
        '<path d="M40 108Q37 146 44 178A76 22 0 0 0 196 178Q203 146 200 108Z" fill="url(#' + p + 'b)"/>' +
        '<g fill="none" style="stroke:var(--b3)" stroke-width="1.6" opacity=".35">' + coils + '</g>' +
        '<path d="M41 132A79 22 0 0 0 199 132V148A79 22 0 0 1 41 148Z" style="fill:var(--a1)"/>' +
        '<path d="' + zig(132, 148, 79, 22, 120, 13, 42, 198) + '" style="fill:var(--a2)"/>' +
        '<path d="M45 176A76 22 0 0 0 195 176" fill="none" style="stroke:var(--b3)" stroke-width="7" opacity=".45"/>' +
        '<path d="M58 118Q54 150 60 180" fill="none" stroke="#fff" stroke-width="7" stroke-linecap="round" opacity=".38"/>' +
        /* opening, seen once the lid is off */
        '<ellipse cx="120" cy="108" rx="79" ry="21" style="fill:var(--b3)"/>' +
        '<ellipse class="tb-glow" cx="120" cy="110" rx="74" ry="18" fill="url(#' + p + 'g)"/>' +
        /* gold clasp */
        '<g class="tb-clasp"><path d="M103 140Q103 134 109 134H131Q137 134 137 140V160Q137 170 120 177Q103 170 103 160Z" fill="url(#' + p + 'm)" style="stroke:var(--m2)" stroke-width="2"/>' +
          '<circle cx="120" cy="153" r="8" fill="#1fa856" stroke="#0b6531" stroke-width="2"/><circle cx="117" cy="150" r="2.6" fill="#d9ffe8"/>' +
          '<path d="M107 140Q120 137 133 140" fill="none" stroke="#fff" stroke-width="2.5" stroke-linecap="round" opacity=".7"/></g>' +
        /* lid */
        '<g class="tb-lid">' +
          '<path d="M30 90A90 26 0 0 0 210 90V106A90 26 0 0 1 30 106Z" fill="url(#' + p + 's)"/>' +
          '<path d="' + zig(92, 104, 90, 26, 120, 12, 32, 208) + '" style="fill:var(--a2)" opacity=".9"/>' +
          '<ellipse cx="120" cy="90" rx="90" ry="26" fill="url(#' + p + 't)"/>' +
          '<g fill="none" stroke="#fff" opacity=".22" stroke-width="1.6"><ellipse cx="120" cy="90" rx="70" ry="19"/><ellipse cx="120" cy="90" rx="50" ry="13"/><ellipse cx="120" cy="90" rx="30" ry="8"/></g>' +
          '<path d="M52 80Q80 66 116 65" fill="none" stroke="#fff" stroke-width="5" stroke-linecap="round" opacity=".55"/>' +
          /* ribbon across the lid and down its front */
          '<path d="M31 86Q120 82 209 86L209 96Q120 100 31 96Z" fill="url(#' + p + 'r)"/>' +
          '<path d="M113 65L127 65L130 116L110 116Z M110 116L130 116L130 132L110 132Z" fill="url(#' + p + 'r)"/>' +
          /* bow */
          '<g class="tb-bow">' +
            '<path d="M116 96L102 124L111 120L113 130L124 98Z M124 96L138 124L129 120L127 130L116 98Z" style="fill:var(--r3)"/>' +
            '<path d="M120 90C98 58 66 58 68 80C70 98 100 98 120 92Z" fill="url(#' + p + 'r)"/>' +
            '<path d="M120 90C142 58 174 58 172 80C170 98 140 98 120 92Z" fill="url(#' + p + 'r)"/>' +
            '<path d="M117 89C102 72 84 70 82 80C81 88 100 92 117 91Z M123 89C138 72 156 70 158 80C159 88 140 92 123 91Z" style="fill:var(--r3)" opacity=".35"/>' +
            '<path d="M78 74Q86 64 100 68" fill="none" stroke="#fff" stroke-width="3.5" stroke-linecap="round" opacity=".7"/>' +
            '<rect x="110" y="82" width="20" height="17" rx="7" fill="url(#' + p + 'r)" style="stroke:var(--r3)" stroke-width="1.5"/>' +
            '<path d="M114 87Q120 84 126 87" fill="none" stroke="#fff" stroke-width="2.5" stroke-linecap="round" opacity=".75"/>' +
          '</g>' +
        '</g>' +
      '</g></svg></span>';
  }
  /* glossy 3D prize art for the reward pop-up */
  function art3d(kind) {
    var p = 'a3' + (++uid);
    var gold = '<linearGradient id="' + p + 'gd" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#fff3b0"/><stop offset=".45" stop-color="#ffc928"/><stop offset="1" stop-color="#e08a00"/></linearGradient>';
    if (kind === 'cash') {
      var coins = '';
      for (var i = 0; i < 4; i++) {
        var y = 92 - i * 11;
        coins += '<path d="M24 ' + y + 'v8a32 11 0 0 0 64 0v-8z" fill="#c97800"/><ellipse cx="56" cy="' + y + '" rx="32" ry="11" fill="url(#' + p + 'gd)" stroke="#b56a00" stroke-width="1.5"/><ellipse cx="56" cy="' + y + '" rx="21" ry="6.5" fill="none" stroke="#fff3b0" stroke-width="2" opacity=".8"/>';
      }
      return '<svg viewBox="0 0 120 120"><defs>' + gold + '</defs>' + coins +
        '<g transform="rotate(14 92 70)"><circle cx="92" cy="70" r="22" fill="#c97800"/><circle cx="90" cy="68" r="22" fill="url(#' + p + 'gd)" stroke="#b56a00" stroke-width="1.5"/><circle cx="90" cy="68" r="15" fill="none" stroke="#fff3b0" stroke-width="2" opacity=".8"/><text x="90" y="73" text-anchor="middle" font-size="13" font-weight="900" fill="#a35a00" font-family="Switzer,Arial">ETB</text></g>' +
        '<path d="M34 50l2 5 5 2-5 2-2 5-2-5-5-2 5-2z M100 28l1.5 4 4 1.5-4 1.5-1.5 4-1.5-4-4-1.5 4-1.5z" fill="#fff"/></svg>';
    }
    if (kind === 'points' || kind === 'none') {
      var star = 'M60 10C63 10 65 12 66.5 15L76 36L99 39C105 40 107 47 103 51L86 67L90 90C91 96 85 100 80 97L60 86L40 97C35 100 29 96 30 90L34 67L17 51C13 47 15 40 21 39L44 36L53.5 15C55 12 57 10 60 10Z';
      if (kind === 'none') return '<svg viewBox="0 0 120 120"><defs><linearGradient id="' + p + 'h" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#ff9a9a"/><stop offset="1" stop-color="#c8211c"/></linearGradient></defs>' +
        '<path d="M60 104C40 90 14 72 14 46C14 30 26 18 41 18C50 18 56 23 60 30C64 23 70 18 79 18C94 18 106 30 106 46C106 72 80 90 60 104Z" fill="#8e1714" transform="translate(0 5)"/>' +
        '<path d="M60 104C40 90 14 72 14 46C14 30 26 18 41 18C50 18 56 23 60 30C64 23 70 18 79 18C94 18 106 30 106 46C106 72 80 90 60 104Z" fill="url(#' + p + 'h)"/>' +
        '<path d="M28 44C28 34 34 28 42 28" fill="none" stroke="#fff" stroke-width="7" stroke-linecap="round" opacity=".6"/></svg>';
      return '<svg viewBox="0 0 120 120"><defs>' + gold + '</defs><path d="' + star + '" fill="#d17a00" transform="translate(0 6)"/><path d="' + star + '" fill="url(#' + p + 'gd)" stroke="#e8a000" stroke-width="2"/>' +
        '<path d="M44 44Q50 30 58 22" fill="none" stroke="#fff" stroke-width="6" stroke-linecap="round" opacity=".7"/><circle cx="48" cy="58" r="5" fill="#7a4300"/><circle cx="72" cy="58" r="5" fill="#7a4300"/><path d="M52 70Q60 77 68 70" fill="none" stroke="#7a4300" stroke-width="3.5" stroke-linecap="round"/></svg>';
    }
    /* everything else: a glossy rounded 3D badge with the prize icon */
    var col = kind === 'ticket' ? ['#fff0a8', '#f2b51f', '#a87108'] : kind === 'fee' ? ['#ff9a9a', '#e2332f', '#8e1714'] : ['#8af0b4', '#1fa856', '#0b5a2c'];
    return '<svg viewBox="0 0 120 120"><defs><linearGradient id="' + p + 'c" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="' + col[0] + '"/><stop offset=".55" stop-color="' + col[1] + '"/><stop offset="1" stop-color="' + col[2] + '"/></linearGradient></defs>' +
      '<rect x="16" y="22" width="88" height="88" rx="26" fill="' + col[2] + '"/><rect x="16" y="14" width="88" height="88" rx="26" fill="url(#' + p + 'c)"/>' +
      '<path d="M30 40Q32 26 48 24" fill="none" stroke="#fff" stroke-width="6" stroke-linecap="round" opacity=".6"/>' +
      '<g transform="translate(32 30) scale(2.35)" fill="none" stroke="#fff" stroke-width="2.1" stroke-linecap="round" stroke-linejoin="round">' + ICO[kind].replace(/<\/?svg[^>]*>/g, '') + '</g></svg>';
  }

  var SPARK = 'M0 -10Q1.6 -1.6 10 0Q1.6 1.6 0 10Q-1.6 1.6 -10 0Q-1.6 -1.6 0 -10Z';
  var IMG = 'assets/gift/', uid = 0;

  /* ---------- the realistic gift box ----------
     One video of the box, cut by tools/box_video.py into three animated
     WebP files in assets/gift/box: idle (loops), open (plays once) and glow
     (loops). The prize is not in the video: the game raises any prize
     picture out of the opening described in box.json. Swap the video and
     the game keeps working. ?box=3d shows the drawn 3D box instead. */
  var BOXDIR = IMG + 'box/', BOXP = null, blobs = {};
  var REAL = new URLSearchParams(location.search).get('box') !== '3d';
  function boxLoad() {
    if (BOXP) return BOXP;
    BOXP = fetch(BOXDIR + 'box.json').then(function (r) { if (!r.ok) throw new Error('box.json'); return r.json(); }).then(function (m) {
      return Promise.all(['idle', 'open', 'glow'].map(function (k) {
        return fetch(BOXDIR + m[k].src).then(function (r) { return r.blob(); }).then(function (b) { blobs[k] = b; });
      })).then(function () { return m; });
    });
    BOXP.catch(function () { BOXP = null; });
    return BOXP;
  }
  /* a fresh blob URL each time, so the animation always starts at its first
     frame; the new picture is decoded before it replaces the old one */
  function boxPlay(img, part) {
    var n = new Image(); n.className = img.className; n.alt = ''; n.draggable = false;
    n.src = URL.createObjectURL(blobs[part]);
    return (n.decode ? n.decode() : Promise.resolve()).catch(function () {}).then(function () {
      var old = img.src; if (img.parentNode) img.parentNode.replaceChild(n, img);
      if (old.indexOf('blob:') === 0) setTimeout(function () { URL.revokeObjectURL(old); }, 1000);
      return n;
    });
  }
  function realBox() {
    return '<span class="rb-in"><img class="rb-img" src="' + BOXDIR + 'box-poster.webp" alt="" draggable="false"><span class="rb-pz"><span class="rb-pzi"></span></span></span>';
  }

  /* ---------- the festive banner ----------
     Shown on success pages instead of the plain card while a campaign runs.
     Change the words here for the next holiday; ?campaign=off hides it. */
  var CAMPAIGN = { on: new URLSearchParams(location.search).get('campaign') !== 'off', am: '\u12e8\u1308\u1293 \u12a0\u1263\u1275', wheel: 'LUCKY SPIN', box: 'LUCKY GIFT', pill: 'Genna gifts \u00b7 Tap to play' };
  var HAT = '<svg class="gb-hat" viewBox="0 0 60 52"><defs><linearGradient id="gbh" x1="0" x2="1"><stop offset="0" stop-color="#a5121b"/><stop offset=".5" stop-color="#ff4a3d"/><stop offset="1" stop-color="#b3141d"/></linearGradient></defs><path d="M6 40Q16 8 44 4Q56 4 52 18Q44 16 42 40Z" fill="url(#gbh)"/><rect x="2" y="35" width="46" height="13" rx="6.5" fill="#fff"/><circle cx="52" cy="18" r="7.5" fill="#fff"/><path d="M8 38h36" stroke="#e8e2d8" stroke-width="2" stroke-linecap="round" opacity=".7"/></svg>';
  function banner(ref, game) {
    var bulbs = '', cols = ['#ffe08a', '#7dffb0', '#ff9a8a'];
    for (var i = 0; i < 13; i++) {
      var x = 8 + i * 30, y = 12 + Math.sin(i * 1.3) * 3 + (i % 2 ? 6 : 2);
      bulbs += '<g class="gb-bulb" style="animation-delay:' + (i % 3) * .45 + 's"><circle cx="' + x + '" cy="' + (y + 6) + '" r="7" fill="' + cols[i % 3] + '" opacity=".35"/><circle cx="' + x + '" cy="' + (y + 6) + '" r="3.6" fill="' + cols[i % 3] + '"/></g>';
    }
    var wire = '<span class="gb-wire"><svg viewBox="0 0 380 34" preserveAspectRatio="none"><path d="M0 8Q15 22 30 10T60 12T90 10T120 12T150 10T180 12T210 10T240 12T270 10T300 12T330 10T360 12T390 10" fill="none" stroke="#5a0d0a" stroke-width="1.5" opacity=".6"/>' + bulbs + '</svg></span>';
    var art = game === 'wheel' ? '<img src="' + IMG + 'wheel-sm.webp" alt="">' : REAL ? '<img class="gb-box" src="' + BOXDIR + 'box-idle.webp" alt="">' : box3d('common');
    return '<button type="button" class="gift-ban" data-gift-ref="' + ref + '" data-gift-open aria-label="' + (game === 'wheel' ? CAMPAIGN.wheel : CAMPAIGN.box) + '">' + wire + '<span class="gb-glint"></span>' +
      '<span class="gb-txt"><span class="gb-am">' + CAMPAIGN.am + '</span><span class="gb-big">' + (game === 'wheel' ? CAMPAIGN.wheel : CAMPAIGN.box) + '</span><span class="gb-pill">' + CAMPAIGN.pill + '</span></span>' +
      '<span class="gb-art">' + art + HAT + '</span></button>';
  }

  /* ---------- the wheel ----------
     Your woven wheel, split into three photo layers on one 800 x 800 frame:
     wheel-ring (fixed woven border), wheel-disc (the 8 segments and pegs, the
     part that spins) and wheel-hub (the fixed SPIN button). The pointer is
     drawn on top so it can flick each time a peg passes it.
     Segments clockwise from the top, and the prizes they stand for: */
  var SEGS = [
    { icon: 'gift', ids: ['air10', 'air25'] },   /* 0  gift, cream   */
    { icon: 'percent', ids: ['fee'] },           /* 1  % ticket, red */
    { icon: 'coins', ids: ['cash20'] },          /* 2  coins, cream  */
    { icon: 'trophy', ids: ['cash100'] },        /* 3  trophy, red   */
    { icon: 'star', ids: ['points'] },           /* 4  star, cream   */
    { icon: 'ticket', ids: ['ticket'] },         /* 5  % ticket, red */
    { icon: 'gift', ids: ['data'] },             /* 6  gift, cream   */
    { icon: 'star', ids: ['none'] }              /* 7  star, red: try again */
  ];
  function segOf(id) { for (var i = 0; i < SEGS.length; i++) if (SEGS[i].ids.indexOf(id) > -1) return i; return 7; }
  function wheel() {
    return '<span class="wh">' +
      '<img class="wh-ring" src="' + IMG + 'wheel-ring.webp" alt="" draggable="false">' +
      '<img class="wh-disc" src="' + IMG + 'wheel-disc.webp" alt="" draggable="false">' +
      '<svg class="wh-win" viewBox="0 0 800 800" aria-hidden="true"><defs><radialGradient id="whg" cx="400" cy="400" r="330" gradientUnits="userSpaceOnUse"><stop offset=".3" stop-color="#fff3c4" stop-opacity="0"/><stop offset="1" stop-color="#ffe7a0" stop-opacity=".75"/></radialGradient></defs>' +
        '<path d="M400 400L273.7 95.1A330 330 0 0 1 526.3 95.1Z" fill="url(#whg)" stroke="#ffe7a0" stroke-width="6" stroke-linejoin="round"/></svg>' +
      '<img class="wh-hub" src="' + IMG + 'wheel-hub.webp" alt="" draggable="false">' +
      '<svg class="wh-ptr" viewBox="0 0 90 124" aria-hidden="true"><defs>' +
        '<linearGradient id="whp" x1="0" x2="1"><stop offset="0" stop-color="#a5121b"/><stop offset=".45" stop-color="#ef3b43"/><stop offset="1" stop-color="#b3141d"/></linearGradient>' +
        '<radialGradient id="whk" cx=".35" cy=".3" r=".8"><stop offset="0" stop-color="#fff3c4"/><stop offset=".5" stop-color="#e0a93b"/><stop offset="1" stop-color="#8a5a12"/></radialGradient>' +
        '<filter id="whs" x="-30%" y="-20%" width="160%" height="150%"><feDropShadow dx="0" dy="4" stdDeviation="3.5" flood-color="#3b0a05" flood-opacity=".45"/></filter></defs>' +
        '<g filter="url(#whs)"><path d="M8 10Q45 0 82 10Q86 12 84 17L49 116Q45 124 41 116L6 17Q4 12 8 10Z" fill="url(#whp)"/>' +
        '<path d="M14 15Q45 7 76 15" fill="none" stroke="#ffb0b4" stroke-width="3" stroke-linecap="round" opacity=".7"/>' +
        '<circle cx="45" cy="30" r="12" fill="url(#whk)" stroke="#7a4a0c" stroke-width="1.2"/></g></svg>' +
    '</span>';
  }
  /* Spin so segment i stops under the pointer. The pointer flicks whenever a
     peg (the segment edges, every 45 deg) passes it. */
  function spin(wh, i, done) {
    var disc = wh.querySelector('.wh-disc'), ptr = wh.querySelector('.wh-ptr');
    var jitter = (Math.random() * 2 - 1) * 15, turns = 6;
    var target = turns * 360 + ((360 - i * 45) % 360) + jitter, DUR = 5200;
    var t0 = performance.now(), lastEdge = 0;
    /* ease-out: fast start, long slow finish */
    function ease(t) { return 1 - Math.pow(1 - t, 4); }
    function tick(now) {
      var t = Math.min(1, (now - t0) / DUR), a = target * ease(t);
      disc.style.transform = 'rotate(' + a + 'deg)';
      var edge = Math.floor((a + 22.5) / 45);
      if (edge !== lastEdge) {
        lastEdge = edge;
        var speed = 4 * Math.pow(1 - t, 3) * target / DUR * 1000;   /* deg per second */
        ptr.style.setProperty('--kick', Math.max(8, Math.min(26, speed / 40)) + 'deg');
        ptr.classList.remove('kick'); void ptr.offsetWidth; ptr.classList.add('kick');
      }
      if (t < 1) requestAnimationFrame(tick);
      else { wh.classList.add('won'); done(); }
    }
    wh.classList.add('spinning');
    requestAnimationFrame(tick);
  }

  /* ---------- prize icons ---------- */
  var ICO = {
    airtime: '<svg viewBox="0 0 24 24"><rect x="6.5" y="2.5" width="11" height="19" rx="2.5"/><path d="M10.5 18.5h3M12 7.5v6M9.5 10.5h5"/></svg>',
    data: '<svg viewBox="0 0 24 24"><path d="M2.5 9a14 14 0 0 1 19 0M5.5 12.5a9.5 9.5 0 0 1 13 0M8.5 16a5 5 0 0 1 7 0"/><circle cx="12" cy="19.2" r="1.2"/></svg>',
    cash: '<svg viewBox="0 0 24 24"><rect x="2.5" y="6" width="19" height="12" rx="2.5"/><circle cx="12" cy="12" r="2.8"/><path d="M6 9.5v5M18 9.5v5"/></svg>',
    ticket: '<svg viewBox="0 0 24 24"><path d="M3 8a2 2 0 0 0 0 4 2 2 0 0 0 0 4v2.5h18V16a2 2 0 0 1 0-4 2 2 0 0 1 0-4V5.5H3z"/><path d="M14.5 6v2M14.5 11v2M14.5 16v2"/></svg>',
    points: '<svg viewBox="0 0 24 24"><path d="m12 3 2.7 5.5 6 .9-4.4 4.2 1 6-5.3-2.8-5.3 2.8 1-6-4.4-4.2 6-.9z"/></svg>',
    fee: '<svg viewBox="0 0 24 24"><path d="M3.5 12.5V4.5h8l9 9-8 8z"/><circle cx="8" cy="9" r="1.5"/><path d="m10.5 16.5 5-5"/></svg>',
    none: '<svg viewBox="0 0 24 24"><path d="M12 20s-7.5-4.6-7.5-10A4.3 4.3 0 0 1 12 7.3 4.3 4.3 0 0 1 19.5 10c0 5.4-7.5 10-7.5 10z"/></svg>'
  };

  /* ---------- styles ---------- */
  /* straight tibeb strip (tile 80x124, see assets/gift/tibeb-strip-tile.svg): red for white surfaces, white for red ones */
  var TIBEB = 'url("data:image/svg+xml,%3Csvg xmlns=\'http://www.w3.org/2000/svg\' viewBox=\'0 0 80 124\' width=\'80\' height=\'124\'%3E%3Cg fill=\'%23DE383C\'%3E%3Crect x=\'2\' y=\'2\' width=\'28\' height=\'5\' rx=\'2.5\'/%3E%3Crect x=\'36\' y=\'2\' width=\'8\' height=\'5\' rx=\'2.5\'/%3E%3Crect x=\'50\' y=\'2\' width=\'28\' height=\'5\' rx=\'2.5\'/%3E%3Crect x=\'17.57\' y=\'13.00\' width=\'4.86\' height=\'3.29\' rx=\'1.65\'/%3E%3Crect x=\'15.14\' y=\'17.57\' width=\'9.71\' height=\'3.29\' rx=\'1.65\'/%3E%3Crect x=\'12.71\' y=\'22.14\' width=\'6.49\' height=\'3.29\' rx=\'1.65\'/%3E%3Crect x=\'20.80\' y=\'22.14\' width=\'6.49\' height=\'3.29\' rx=\'1.65\'/%3E%3Crect x=\'10.29\' y=\'26.71\' width=\'8.91\' height=\'3.29\' rx=\'1.65\'/%3E%3Crect x=\'20.80\' y=\'26.71\' width=\'8.91\' height=\'3.29\' rx=\'1.65\'/%3E%3Crect x=\'7.86\' y=\'31.29\' width=\'11.34\' height=\'3.29\' rx=\'1.65\'/%3E%3Crect x=\'20.80\' y=\'31.29\' width=\'11.34\' height=\'3.29\' rx=\'1.65\'/%3E%3Crect x=\'5.43\' y=\'35.86\' width=\'13.77\' height=\'3.29\' rx=\'1.65\'/%3E%3Crect x=\'20.80\' y=\'35.86\' width=\'13.77\' height=\'3.29\' rx=\'1.65\'/%3E%3Crect x=\'3.00\' y=\'40.43\' width=\'16.20\' height=\'3.29\' rx=\'1.65\'/%3E%3Crect x=\'20.80\' y=\'40.43\' width=\'16.20\' height=\'3.29\' rx=\'1.65\'/%3E%3Cpath d=\'M63.64%2C33.72Q60.00%2C41.00 56.36%2C33.72L50.64%2C22.28Q47.00%2C15.00 54.28%2C15.00L65.72%2C15.00Q73.00%2C15.00 69.36%2C22.28Z\'/%3E%3Crect x=\'1\' y=\'51\' width=\'25\' height=\'3.5\' rx=\'1.75\'/%3E%3Crect x=\'32\' y=\'51\' width=\'47\' height=\'3.5\' rx=\'1.75\'/%3E%3Crect x=\'17.57\' y=\'60.00\' width=\'4.86\' height=\'3.29\' rx=\'1.65\'/%3E%3Crect x=\'15.14\' y=\'64.57\' width=\'9.71\' height=\'3.29\' rx=\'1.65\'/%3E%3Crect x=\'12.71\' y=\'69.14\' width=\'6.49\' height=\'3.29\' rx=\'1.65\'/%3E%3Crect x=\'20.80\' y=\'69.14\' width=\'6.49\' height=\'3.29\' rx=\'1.65\'/%3E%3Crect x=\'10.29\' y=\'73.71\' width=\'8.91\' height=\'3.29\' rx=\'1.65\'/%3E%3Crect x=\'20.80\' y=\'73.71\' width=\'8.91\' height=\'3.29\' rx=\'1.65\'/%3E%3Crect x=\'7.86\' y=\'78.29\' width=\'11.34\' height=\'3.29\' rx=\'1.65\'/%3E%3Crect x=\'20.80\' y=\'78.29\' width=\'11.34\' height=\'3.29\' rx=\'1.65\'/%3E%3Crect x=\'5.43\' y=\'82.86\' width=\'13.77\' height=\'3.29\' rx=\'1.65\'/%3E%3Crect x=\'20.80\' y=\'82.86\' width=\'13.77\' height=\'3.29\' rx=\'1.65\'/%3E%3Crect x=\'3.00\' y=\'87.43\' width=\'16.20\' height=\'3.29\' rx=\'1.65\'/%3E%3Crect x=\'20.80\' y=\'87.43\' width=\'16.20\' height=\'3.29\' rx=\'1.65\'/%3E%3Crect x=\'57.57\' y=\'60.00\' width=\'4.86\' height=\'3.29\' rx=\'1.65\'/%3E%3Crect x=\'55.14\' y=\'64.57\' width=\'9.71\' height=\'3.29\' rx=\'1.65\'/%3E%3Crect x=\'52.71\' y=\'69.14\' width=\'6.49\' height=\'3.29\' rx=\'1.65\'/%3E%3Crect x=\'60.80\' y=\'69.14\' width=\'6.49\' height=\'3.29\' rx=\'1.65\'/%3E%3Crect x=\'50.29\' y=\'73.71\' width=\'8.91\' height=\'3.29\' rx=\'1.65\'/%3E%3Crect x=\'60.80\' y=\'73.71\' width=\'8.91\' height=\'3.29\' rx=\'1.65\'/%3E%3Crect x=\'47.86\' y=\'78.29\' width=\'11.34\' height=\'3.29\' rx=\'1.65\'/%3E%3Crect x=\'60.80\' y=\'78.29\' width=\'11.34\' height=\'3.29\' rx=\'1.65\'/%3E%3Crect x=\'45.43\' y=\'82.86\' width=\'13.77\' height=\'3.29\' rx=\'1.65\'/%3E%3Crect x=\'60.80\' y=\'82.86\' width=\'13.77\' height=\'3.29\' rx=\'1.65\'/%3E%3Crect x=\'43.00\' y=\'87.43\' width=\'16.20\' height=\'3.29\' rx=\'1.65\'/%3E%3Crect x=\'60.80\' y=\'87.43\' width=\'16.20\' height=\'3.29\' rx=\'1.65\'/%3E%3Cpath d=\'M16.92%2C100.76Q20.00%2C96.00 23.08%2C100.76L27.92%2C108.24Q31.00%2C113.00 24.84%2C113.00L15.16%2C113.00Q9.00%2C113.00 12.08%2C108.24Z\'/%3E%3Cpath d=\'M56.92%2C100.76Q60.00%2C96.00 63.08%2C100.76L67.92%2C108.24Q71.00%2C113.00 64.84%2C113.00L55.16%2C113.00Q49.00%2C113.00 52.08%2C108.24Z\'/%3E%3Crect x=\'4\' y=\'117\' width=\'18\' height=\'5\' rx=\'2.5\'/%3E%3Crect x=\'28\' y=\'117\' width=\'6\' height=\'5\' rx=\'2.5\'/%3E%3Crect x=\'40\' y=\'117\' width=\'36\' height=\'5\' rx=\'2.5\'/%3E%3C/g%3E%3C/svg%3E")';
  var TIBEB_W = 'url("data:image/svg+xml,%3Csvg xmlns=\'http://www.w3.org/2000/svg\' viewBox=\'0 0 80 124\' width=\'80\' height=\'124\'%3E%3Cg fill=\'%23ffffff\'%3E%3Crect x=\'2\' y=\'2\' width=\'28\' height=\'5\' rx=\'2.5\'/%3E%3Crect x=\'36\' y=\'2\' width=\'8\' height=\'5\' rx=\'2.5\'/%3E%3Crect x=\'50\' y=\'2\' width=\'28\' height=\'5\' rx=\'2.5\'/%3E%3Crect x=\'17.57\' y=\'13.00\' width=\'4.86\' height=\'3.29\' rx=\'1.65\'/%3E%3Crect x=\'15.14\' y=\'17.57\' width=\'9.71\' height=\'3.29\' rx=\'1.65\'/%3E%3Crect x=\'12.71\' y=\'22.14\' width=\'6.49\' height=\'3.29\' rx=\'1.65\'/%3E%3Crect x=\'20.80\' y=\'22.14\' width=\'6.49\' height=\'3.29\' rx=\'1.65\'/%3E%3Crect x=\'10.29\' y=\'26.71\' width=\'8.91\' height=\'3.29\' rx=\'1.65\'/%3E%3Crect x=\'20.80\' y=\'26.71\' width=\'8.91\' height=\'3.29\' rx=\'1.65\'/%3E%3Crect x=\'7.86\' y=\'31.29\' width=\'11.34\' height=\'3.29\' rx=\'1.65\'/%3E%3Crect x=\'20.80\' y=\'31.29\' width=\'11.34\' height=\'3.29\' rx=\'1.65\'/%3E%3Crect x=\'5.43\' y=\'35.86\' width=\'13.77\' height=\'3.29\' rx=\'1.65\'/%3E%3Crect x=\'20.80\' y=\'35.86\' width=\'13.77\' height=\'3.29\' rx=\'1.65\'/%3E%3Crect x=\'3.00\' y=\'40.43\' width=\'16.20\' height=\'3.29\' rx=\'1.65\'/%3E%3Crect x=\'20.80\' y=\'40.43\' width=\'16.20\' height=\'3.29\' rx=\'1.65\'/%3E%3Cpath d=\'M63.64%2C33.72Q60.00%2C41.00 56.36%2C33.72L50.64%2C22.28Q47.00%2C15.00 54.28%2C15.00L65.72%2C15.00Q73.00%2C15.00 69.36%2C22.28Z\'/%3E%3Crect x=\'1\' y=\'51\' width=\'25\' height=\'3.5\' rx=\'1.75\'/%3E%3Crect x=\'32\' y=\'51\' width=\'47\' height=\'3.5\' rx=\'1.75\'/%3E%3Crect x=\'17.57\' y=\'60.00\' width=\'4.86\' height=\'3.29\' rx=\'1.65\'/%3E%3Crect x=\'15.14\' y=\'64.57\' width=\'9.71\' height=\'3.29\' rx=\'1.65\'/%3E%3Crect x=\'12.71\' y=\'69.14\' width=\'6.49\' height=\'3.29\' rx=\'1.65\'/%3E%3Crect x=\'20.80\' y=\'69.14\' width=\'6.49\' height=\'3.29\' rx=\'1.65\'/%3E%3Crect x=\'10.29\' y=\'73.71\' width=\'8.91\' height=\'3.29\' rx=\'1.65\'/%3E%3Crect x=\'20.80\' y=\'73.71\' width=\'8.91\' height=\'3.29\' rx=\'1.65\'/%3E%3Crect x=\'7.86\' y=\'78.29\' width=\'11.34\' height=\'3.29\' rx=\'1.65\'/%3E%3Crect x=\'20.80\' y=\'78.29\' width=\'11.34\' height=\'3.29\' rx=\'1.65\'/%3E%3Crect x=\'5.43\' y=\'82.86\' width=\'13.77\' height=\'3.29\' rx=\'1.65\'/%3E%3Crect x=\'20.80\' y=\'82.86\' width=\'13.77\' height=\'3.29\' rx=\'1.65\'/%3E%3Crect x=\'3.00\' y=\'87.43\' width=\'16.20\' height=\'3.29\' rx=\'1.65\'/%3E%3Crect x=\'20.80\' y=\'87.43\' width=\'16.20\' height=\'3.29\' rx=\'1.65\'/%3E%3Crect x=\'57.57\' y=\'60.00\' width=\'4.86\' height=\'3.29\' rx=\'1.65\'/%3E%3Crect x=\'55.14\' y=\'64.57\' width=\'9.71\' height=\'3.29\' rx=\'1.65\'/%3E%3Crect x=\'52.71\' y=\'69.14\' width=\'6.49\' height=\'3.29\' rx=\'1.65\'/%3E%3Crect x=\'60.80\' y=\'69.14\' width=\'6.49\' height=\'3.29\' rx=\'1.65\'/%3E%3Crect x=\'50.29\' y=\'73.71\' width=\'8.91\' height=\'3.29\' rx=\'1.65\'/%3E%3Crect x=\'60.80\' y=\'73.71\' width=\'8.91\' height=\'3.29\' rx=\'1.65\'/%3E%3Crect x=\'47.86\' y=\'78.29\' width=\'11.34\' height=\'3.29\' rx=\'1.65\'/%3E%3Crect x=\'60.80\' y=\'78.29\' width=\'11.34\' height=\'3.29\' rx=\'1.65\'/%3E%3Crect x=\'45.43\' y=\'82.86\' width=\'13.77\' height=\'3.29\' rx=\'1.65\'/%3E%3Crect x=\'60.80\' y=\'82.86\' width=\'13.77\' height=\'3.29\' rx=\'1.65\'/%3E%3Crect x=\'43.00\' y=\'87.43\' width=\'16.20\' height=\'3.29\' rx=\'1.65\'/%3E%3Crect x=\'60.80\' y=\'87.43\' width=\'16.20\' height=\'3.29\' rx=\'1.65\'/%3E%3Cpath d=\'M16.92%2C100.76Q20.00%2C96.00 23.08%2C100.76L27.92%2C108.24Q31.00%2C113.00 24.84%2C113.00L15.16%2C113.00Q9.00%2C113.00 12.08%2C108.24Z\'/%3E%3Cpath d=\'M56.92%2C100.76Q60.00%2C96.00 63.08%2C100.76L67.92%2C108.24Q71.00%2C113.00 64.84%2C113.00L55.16%2C113.00Q49.00%2C113.00 52.08%2C108.24Z\'/%3E%3Crect x=\'4\' y=\'117\' width=\'18\' height=\'5\' rx=\'2.5\'/%3E%3Crect x=\'28\' y=\'117\' width=\'6\' height=\'5\' rx=\'2.5\'/%3E%3Crect x=\'40\' y=\'117\' width=\'36\' height=\'5\' rx=\'2.5\'/%3E%3C/g%3E%3C/svg%3E")';
  function css() {
    if (document.getElementById('giftCss')) return;
    var s = document.createElement('style'); s.id = 'giftCss';
    s.textContent =
      /* the photo basket: every layer fills the same frame */
      /* the 3D gift box */
      '.tb{position:relative;display:block;width:100%;aspect-ratio:240/230}' +
      '.tb svg{position:absolute;inset:0;width:100%;height:100%;overflow:visible}' +
      '.tb-box,.tb-lid,.tb-bow{transform-box:view-box}' +
      '.tb-box{transform-origin:120px 200px}' +
      '.tb-lid{transform-origin:120px 100px}' +
      '.tb-glow{opacity:0;transition:opacity .4s}' +
      '.tb.idle .tb-box{animation:tbBob 2.4s ease-in-out infinite}' +
      '@keyframes tbBob{0%,100%{transform:translateY(0)}50%{transform:translateY(-6px)}}' +
      '.tb.hit .tb-box{animation:tbHit .42s cubic-bezier(.3,1.5,.5,1)}' +
      '.tb.hit .tb-lid{animation:tbHop .42s ease-out}' +
      '@keyframes tbHit{0%{transform:none}22%{transform:scale(1.13,.84)}50%{transform:scale(.93,1.1) translateY(-8px)}75%{transform:scale(1.03,.97)}100%{transform:none}}' +
      '@keyframes tbHop{40%{transform:translateY(-14px) rotate(-5deg)}100%{transform:none}}' +
      '.tb.ready .tb-box{animation:tbReady .9s ease-in-out infinite}' +
      '@keyframes tbReady{0%,100%{transform:rotate(0)}15%{transform:rotate(-4deg)}30%{transform:rotate(4deg)}45%{transform:rotate(-2deg)}60%{transform:rotate(0)}}' +
      '.tb.open .tb-box{animation:tbHit .42s cubic-bezier(.3,1.5,.5,1)}' +
      '.tb.open .tb-lid{animation:tbOff .8s cubic-bezier(.25,1.4,.5,1) forwards}' +
      '.tb.open .tb-glow{opacity:1}' +
      '@keyframes tbOff{0%{transform:none}30%{transform:translateY(-30px) scale(1.04)}100%{transform:translate(46px,-96px) rotate(24deg)}}' +
      /* tier, sparks, taps */
      '.tb-tier{display:inline-block;padding:5px 14px;border-radius:14px;background:#fff;border:1.5px solid currentColor;color:#c8211c;font-size:12px;font-weight:900;letter-spacing:1.5px;box-shadow:0 4px 12px rgba(22,24,29,.08)}' +
      '.tb-tier.pop{animation:tierPop .5s cubic-bezier(.3,1.6,.5,1)}' +
      '@keyframes tierPop{0%{transform:scale(.4)}60%{transform:scale(1.25)}100%{transform:none}}' +
      '.gift-ov[data-tier=rare] .tb-tier{color:#0b6531}.gift-ov[data-tier=epic] .tb-tier{color:#a35a00;background:linear-gradient(135deg,#fff7cf,#ffe08a)}' +
      '.gift-ov[data-tier=rare]{background:radial-gradient(120% 70% at 50% 45%,#f2fff7 0%,#c8f2d8 55%,#8fdcae 100%)}' +
      '.gift-ov[data-tier=epic]{background:radial-gradient(120% 70% at 50% 45%,#fffbe6 0%,#ffe9a6 55%,#f6c75a 100%)}' +
      '.gift-ov{transition:opacity .25s,background .5s}' +
      '.tb-flash{position:absolute;left:50%;top:50%;width:240px;height:240px;margin:-120px 0 0 -120px;border-radius:50%;background:radial-gradient(circle,#fff 0%,rgba(255,255,255,.8) 30%,rgba(255,255,255,0) 70%);opacity:0;pointer-events:none;z-index:3}' +
      '.tb-flash.go{animation:tbFlash .6s ease-out}' +
      '@keyframes tbFlash{0%{opacity:0;transform:scale(.3)}30%{opacity:1}100%{opacity:0;transform:scale(1.6)}}' +
      '.tb-sp{position:absolute;left:50%;top:48%;width:16px;height:16px;margin:-8px;z-index:3;pointer-events:none;animation:tbSp .7s cubic-bezier(.2,.8,.4,1) forwards}' +
      '.tb-sp svg{width:100%;height:100%}' +
      '@keyframes tbSp{0%{transform:translate(0,0) scale(.2) rotate(0)}60%{opacity:1}100%{transform:translate(var(--dx),var(--dy)) scale(var(--s,1)) rotate(140deg);opacity:0}}' +
      '.tb-dots{display:flex;gap:10px;justify-content:center;margin-top:16px}' +
      '.tb-dots i{width:14px;height:14px;border-radius:50%;background:#e8e8e8;box-shadow:inset 0 -2px 0 rgba(0,0,0,.08);transition:background .25s,transform .25s}' +
      '.tb-dots i.on{background:#c8211c;transform:scale(1.15)}' +
      '.gift-ov[data-tier=rare] .tb-dots i.on{background:#1fa856}.gift-ov[data-tier=epic] .tb-dots i.on{background:#e0a020}' +
      '.tb-say{margin-top:12px;font-size:20px;font-weight:900;color:#16181d;letter-spacing:.2px;text-align:center}' +
      '.tb-say.pulse{animation:gtPulse 1s ease-in-out infinite}' +
      '.gift-ov.is-box .gift-stage{margin-top:22px}' +
      '.gift-ov.is-box .gift-big{width:270px;animation:none}' +
      '.gift-ov.is-box .gift-tier-row{text-align:center;margin-bottom:6px}' +
      /* reward pop-up: icon pops, bursts into sparkles, card flips in */
      '.gp{position:absolute;inset:0;z-index:6;display:flex;align-items:center;justify-content:center;background:rgba(30,12,2,0);transition:background .35s}' +
      '.gp.on{background:rgba(255,255,255,.94)}' +
      '.gp-ico{position:absolute;left:50%;top:44%;width:150px;height:150px;margin:-75px;animation:gpIco .95s cubic-bezier(.3,1.5,.5,1) forwards;filter:drop-shadow(0 12px 18px rgba(0,0,0,.3))}' +
      '.gp-ico svg,.gp-art svg{width:100%;height:100%;overflow:visible}' +
      '@keyframes gpIco{0%{transform:scale(.1) rotate(-30deg);opacity:0}35%{transform:scale(1.15) rotate(6deg);opacity:1}62%{transform:scale(1)}80%{transform:scale(1.35);opacity:1}100%{transform:scale(.2);opacity:0}}' +
      '.gp-sp{position:absolute;left:50%;top:44%;width:18px;height:18px;margin:-9px;opacity:0;animation:gpSp 1.1s ease-in-out .7s forwards}' +
      '.gp-sp svg{width:100%;height:100%}' +
      '@keyframes gpSp{0%{opacity:0;transform:translate(0,0) scale(.3)}15%{opacity:1}55%{opacity:1;transform:translate(var(--dx),var(--dy)) scale(var(--s)) rotate(120deg)}100%{opacity:0;transform:translate(var(--ex),var(--ey)) scale(.2) rotate(260deg)}}' +
      '.gp-halo{position:absolute;left:50%;top:50%;width:460px;height:460px;margin:-260px 0 0 -230px;border-radius:50%;background:repeating-conic-gradient(from 0deg,rgba(226,51,47,.10) 0 8deg,rgba(226,51,47,0) 8deg 20deg);-webkit-mask:radial-gradient(circle,#000 20%,transparent 66%);mask:radial-gradient(circle,#000 20%,transparent 66%);opacity:0;transform:scale(.3);pointer-events:none}' +
      '.gp.card .gp-halo{opacity:1;transform:scale(1);transition:opacity .5s,transform .8s cubic-bezier(.3,1.3,.5,1);animation:gfSpin 16s linear infinite}' +
      '.gp.lose .gp-halo{opacity:.35}' +
      '.gp-card{position:relative;width:300px;padding:62px 22px 20px;border-radius:26px;background:#fff;text-align:center;box-shadow:0 0 0 1px #eee,0 20px 50px rgba(22,24,29,.14);opacity:0;transform:perspective(800px) rotateY(90deg) scale(.35)}' +
      '.gp.card .gp-card{animation:gpCard .75s cubic-bezier(.25,1.35,.5,1) forwards}' +
      '@keyframes gpCard{0%{opacity:1;transform:perspective(800px) rotateY(100deg) scale(.35)}60%{transform:perspective(800px) rotateY(-12deg) scale(1.06)}100%{opacity:1;transform:none}}' +
      '.gp-card:before{content:"";position:absolute;left:18px;right:18px;top:12px;height:20px;background:' + TIBEB + ' repeat-x center;background-size:13px 20px;opacity:.9}' +
      '.gp-art{position:absolute;left:50%;top:-58px;width:110px;height:110px;margin-left:-55px;filter:drop-shadow(0 10px 14px rgba(0,0,0,.25));animation:gpBob 2.4s ease-in-out infinite}' +
      '@keyframes gpBob{50%{transform:translateY(-6px) rotate(3deg)}}' +
      '.gp-rib{position:absolute;top:18px;width:46px;height:26px}' +
      '.gp-rib.l{left:-16px;transform:rotate(-24deg)}.gp-rib.r{right:-16px;transform:rotate(24deg) scaleX(-1)}' +
      '.gp-am{font-family:"Noto Sans Ethiopic","Kefa","Nyala","Ebrima",sans-serif;font-size:13px;font-weight:700;color:#1b7341}' +
      '.gp-t{margin-top:2px;font-size:20px;font-weight:900;color:#16181d}' +
      '.gp-amt{margin-top:8px;font-size:56px;line-height:1;font-weight:900;color:#e2332f;letter-spacing:-1px;text-shadow:0 3px 0 rgba(200,33,28,.15)}' +
      '.gp-amt small{margin-left:4px;font-size:18px;font-weight:900;letter-spacing:0}' +
      '.gp-lbl{margin-top:6px;font-size:14px;font-weight:800;color:#16181d}' +
      '.gp-sub{margin-top:4px;font-size:12.5px;line-height:1.45;color:#6b7280}' +
      '.gp-code{display:inline-block;margin-top:10px;padding:6px 14px;border:1.5px dashed #1c9b52;border-radius:10px;font-size:14px;font-weight:800;letter-spacing:1px;color:#1b7341;background:#fff}' +
      '.gp-btn{display:block;width:100%;height:50px;margin-top:16px;border:none;border-radius:25px;background:linear-gradient(135deg,#1c9b52,#2ec56d);color:#fff;font:inherit;font-size:15px;font-weight:900;letter-spacing:.6px;cursor:pointer;box-shadow:0 6px 0 #0f7a3b,0 10px 20px rgba(28,155,82,.35)}' +
      '.gp-btn:active{transform:translateY(3px);box-shadow:0 3px 0 #0f7a3b}' +
      '.gp.lose .gp-amt{font-size:30px;color:#c41e2a}' +
      /* the festive banner on success pages (campaign) */
      '.gift-ban{position:relative;display:block;width:100%;height:132px;margin:14px 0 0;padding:0;border:none;border-radius:20px;overflow:hidden;cursor:pointer;text-align:left;font:inherit;color:#fff;background:radial-gradient(120% 140% at 80% 30%,#ff5a4a 0%,#d9271f 45%,#a5121b 100%);box-shadow:0 10px 26px rgba(200,33,28,.3)}' +
      '.gift-ban:after{content:"";position:absolute;left:0;right:0;bottom:5px;height:14px;background:' + TIBEB_W + ' repeat-x;background-size:9px 14px;opacity:.85}' +
      '.gb-wire{position:absolute;left:-4%;right:-4%;top:-8px;height:34px}' +
      '.gb-wire svg{width:100%;height:100%}' +
      '.gb-bulb{animation:gbTw 1.4s ease-in-out infinite}' +
      '@keyframes gbTw{50%{opacity:.35}}' +
      '.gb-txt{position:absolute;left:16px;top:28px;right:44%}' +
      '.gb-am{display:block;font-family:"Noto Sans Ethiopic","Kefa","Nyala","Ebrima",sans-serif;font-size:21px;font-weight:800;line-height:1.1;color:#ffe9a0;text-shadow:0 2px 0 rgba(120,10,5,.5)}' +
      '.gb-big{display:block;margin-top:2px;font-size:23px;font-weight:900;line-height:1;letter-spacing:.5px;color:#fff;text-shadow:0 3px 0 rgba(120,10,5,.45)}' +
      '.gb-pill{display:inline-block;margin-top:10px;padding:5px 11px;border:1.5px solid rgba(255,233,160,.8);border-radius:14px;background:rgba(120,10,5,.25);font-size:11px;font-weight:800;color:#fff4d6}' +
      '.gb-art{position:absolute;right:10px;bottom:8px;width:128px;height:118px}' +
      '.gb-art>img,.gb-art>.tb{position:absolute;left:0;bottom:0;width:120px;height:auto}' +
      '.gift-big.rb{width:300px;animation:none}' +
      '.rb-in{position:relative;display:block}' +
      '.gift-ov:not(.picked) .rb-img{animation:rbBreath 2.4s ease-in-out infinite;transform-origin:50% 92%}' +
      '@keyframes rbBreath{0%,100%{transform:none}50%{transform:scale(1.012,.985)}}' +
      '.rb-img{position:relative;z-index:1;display:block;width:100%;height:auto}' +
      '.rb-in:before{content:"";position:absolute;left:10%;right:10%;bottom:-1%;height:9%;border-radius:50%;background:radial-gradient(closest-side,rgba(70,25,0,.38),rgba(70,25,0,0))}' +
      '.rb-in:after{content:"";position:absolute;left:-6%;right:-6%;top:28%;bottom:-4%;border-radius:50%;opacity:0;transition:opacity .45s}' +
      '.gift-ov[data-tier=rare] .rb-in:after{opacity:1;background:radial-gradient(closest-side,rgba(40,200,110,.55),rgba(40,200,110,0))}' +
      '.gift-ov[data-tier=epic] .rb-in:after{opacity:1;background:radial-gradient(closest-side,rgba(255,196,40,.7),rgba(255,196,40,0))}' +
      '.rb-in.hit{animation:tbHit .42s cubic-bezier(.3,1.5,.5,1);transform-origin:50% 92%}' +
      '.rb-in.ready{animation:tbReady .9s ease-in-out infinite;transform-origin:50% 92%}' +
      '.rb-pz{position:absolute;inset:0;z-index:2;pointer-events:none}' +
      '.rb-pzi{position:absolute;opacity:0;filter:drop-shadow(0 0 18px rgba(255,214,120,.9))}' +
      '.rb-pzi svg{width:100%;height:100%;overflow:visible}' +
      '.rb-pzi.go{animation:rbRise 1.1s cubic-bezier(.25,1.25,.45,1) forwards}' +
      '@keyframes rbRise{0%{opacity:1;transform:translateY(var(--from)) scale(.75)}70%{opacity:1;transform:translateY(var(--to)) scale(1.08)}100%{opacity:1;transform:translateY(var(--to)) scale(1)}}' +
      '.gift-ov.reveal .rb-pzi{opacity:0!important;transition:opacity .3s}' +
      '.gb-art>img.gb-box{border-radius:0;animation:none;width:128px;height:118px;object-fit:cover;object-position:50% 100%;filter:drop-shadow(0 6px 8px rgba(80,0,0,.4))}' +
      '.gb-art>img{border-radius:50%;filter:drop-shadow(0 8px 10px rgba(80,0,0,.4));animation:gbSpinIdle 9s linear infinite}' +
      '@keyframes gbSpinIdle{to{transform:rotate(360deg)}}' +
      '.gb-hat{position:absolute;width:58px;right:0;top:-2px;transform:rotate(18deg);filter:drop-shadow(0 4px 4px rgba(80,0,0,.35))}' +
      '.gb-glint{position:absolute;inset:0;background:linear-gradient(110deg,transparent 30%,rgba(255,255,255,.22) 45%,transparent 60%);transform:translateX(-100%);animation:gbGlint 3.6s ease-in-out infinite}' +
      '@keyframes gbGlint{60%,100%{transform:translateX(100%)}}' +
      /* the wheel */
      '.wh{position:relative;display:block;width:100%;aspect-ratio:1}' +
      '.wh>img,.wh>svg{position:absolute;left:0;top:0;width:100%;height:100%;user-select:none;-webkit-user-drag:none}' +
      '.wh-ring{filter:drop-shadow(0 14px 18px rgba(60,25,5,.3))}' +
      '.wh-disc{will-change:transform}' +
      '.wh-hub{transition:transform .15s}' +
      '.gift-wheel:active .wh-hub{transform:scale(.96)}' +
      '.wh:not(.spinning) .wh-hub{animation:whPulse 1.6s ease-in-out infinite}' +
      '@keyframes whPulse{50%{transform:scale(1.04)}}' +
      '.wh-win{opacity:0;transition:opacity .4s;mix-blend-mode:screen}' +
      '.wh.won .wh-win{opacity:1;animation:whWin .8s ease-in-out 3}' +
      '@keyframes whWin{50%{opacity:.35}}' +
      '.wh-ptr{left:44.4%!important;top:-1.2%!important;width:11.2%!important;height:auto!important;aspect-ratio:90/124;transform-origin:50% 24%;z-index:2}' +
      '.wh-ptr.kick{animation:whKick .22s ease-out}' +
      '@keyframes whKick{30%{transform:rotate(var(--kick,18deg))}100%{transform:rotate(0)}}' +
      '.gift-wheel{position:relative;z-index:2;width:330px;max-width:100%;padding:0;border:none;background:none;cursor:pointer;-webkit-tap-highlight-color:transparent}' +
      '.gift-big.gift-wheel{animation:none}' +
      '.gift-wheel:focus-visible{outline:3px solid #1c9b52;outline-offset:6px;border-radius:50%}' +
      '.gift-ov.is-wheel .gift-stage{margin-top:34px}' +
      '.gift-ov.is-wheel.reveal .gift-stage{transform:translateY(-10px) scale(.84)}' +
      '.gift-ov.is-wheel .gift-rays{top:50%}' +
      /* success page card */
      '.gift-card{position:relative;display:flex;align-items:center;gap:12px;width:100%;margin:14px 0 0;padding:20px 14px 14px;border:1px solid #eee;border-radius:18px;background:#fff;text-align:left;font:inherit;color:var(--ink,#16181d);cursor:pointer;overflow:hidden;box-shadow:0 6px 20px rgba(22,24,29,.08)}' +
      '.gift-card:before{content:"";position:absolute;left:0;right:0;top:0;height:10px;background:' + TIBEB + ' repeat-x;background-size:6.5px 10px}' +
      '.gift-card .gc-art{width:74px;flex-shrink:0;animation:gcBob 2.6s ease-in-out infinite}' +
      '.gift-card b{display:block;font-size:14px;font-weight:800}' +
      '.gift-card small{display:block;margin-top:3px;font-size:11.5px;line-height:1.35;color:#7a5a2e}' +
      '.gift-card .gc-go{margin-left:auto;flex-shrink:0;height:32px;padding:0 14px;border-radius:16px;background:linear-gradient(135deg,#c8211c,#e8343e);color:#fff;font-size:12px;font-weight:800;display:flex;align-items:center}' +
      '.gift-card.done{cursor:default;background:#f4fbf6;border-color:#cdebd8;box-shadow:none}' +
      '.gift-card.done .gc-art{animation:none}' +
      '.gift-card .gc-ico{width:44px;height:44px;border-radius:50%;background:#e8f7ee;display:flex;align-items:center;justify-content:center;flex-shrink:0}' +
      '.gift-card .gc-ico svg{width:22px;height:22px;fill:none;stroke:#1b7341;stroke-width:2;stroke-linecap:round;stroke-linejoin:round}' +
      '.gift-card.none .gc-ico{background:#fdecee}.gift-card.none .gc-ico svg{stroke:#c41e2a}' +
      '@keyframes gcBob{0%,100%{transform:translateY(0) rotate(-2deg)}50%{transform:translateY(-3px) rotate(2deg)}}' +
      /* game overlay: one big basket in the middle */
      '.gift-ov{position:fixed;inset:0;z-index:400;display:flex;flex-direction:column;background:#fff;opacity:0;transition:opacity .25s;overflow:hidden;font-family:Switzer,Inter,sans-serif}' +
      '.gift-ov.on{opacity:1}' +
      '.gift-ov:before,.gift-ov:after{content:"";position:absolute;left:0;right:0;height:22px;z-index:1;background:' + TIBEB + ' repeat-x;background-size:14.2px 22px}' +
      '.gift-ov:before{top:0}.gift-ov:after{bottom:0;transform:scaleY(-1)}' +
      '.gift-x{position:absolute;right:14px;top:22px;z-index:5;width:36px;height:36px;border:none;border-radius:50%;background:rgba(255,255,255,.7);cursor:pointer;display:flex;align-items:center;justify-content:center}' +
      '.gift-x svg{width:18px;height:18px;fill:none;stroke:#16181d;stroke-width:2.2;stroke-linecap:round}' +
      '.gift-head{position:relative;z-index:2;padding:54px 26px 0;text-align:center}' +
      '.gift-kick{display:inline-block;padding:5px 12px;border-radius:12px;background:#c8211c;color:#fff;font-size:10px;font-weight:800;letter-spacing:1px}' +
      '.gift-head h2{margin-top:12px;font-size:25px;font-weight:800;color:#16181d;letter-spacing:-.2px}' +
      '.gift-head p{margin-top:6px;font-size:13.5px;line-height:1.45;color:#7a5a2e}' +
      '.gift-stage{position:relative;display:flex;flex-direction:column;align-items:center;margin-top:64px;transition:transform .7s cubic-bezier(.3,1.2,.5,1)}' +
      '.gift-big{position:relative;z-index:2;width:330px;max-width:100%;padding:0;border:none;background:none;cursor:pointer;-webkit-tap-highlight-color:transparent;animation:gbIdle 3.2s ease-in-out infinite}' +
      '.gift-big:focus-visible{outline:3px solid #1c9b52;outline-offset:6px;border-radius:24px}' +
      '@keyframes gbIdle{0%,62%,100%{transform:translateY(0) rotate(0)}70%{transform:translateY(-8px) rotate(-2.5deg)}78%{transform:translateY(-8px) rotate(2.5deg)}86%{transform:translateY(0) rotate(0)}}' +
      '.gift-tap{margin-top:14px;display:inline-flex;align-items:center;gap:8px;padding:9px 16px;border-radius:20px;background:#fff;color:#16181d;font-size:12.5px;font-weight:800;box-shadow:0 6px 16px rgba(120,60,10,.14);animation:gtPulse 1.6s ease-in-out infinite;transition:opacity .3s}' +
      '.gift-tap i{width:8px;height:8px;border-radius:50%;background:#c8211c;box-shadow:0 0 0 0 rgba(200,33,28,.5);animation:gtDot 1.6s infinite}' +
      '@keyframes gtPulse{50%{transform:scale(1.05)}}' +
      '@keyframes gtDot{70%{box-shadow:0 0 0 8px rgba(200,33,28,0)}100%{box-shadow:0 0 0 0 rgba(200,33,28,0)}}' +
      '.gift-ov.picked .gift-big{animation:none;cursor:default}' +
      '.gift-ov.picked .gift-tap{opacity:0}' +
      '.gift-ov.reveal .gift-stage{transform:translateY(-14px) scale(.9)}' +
      /* light rays behind the opened basket */
      '.gift-rays{position:absolute;left:50%;top:30%;width:440px;height:440px;margin:-220px 0 0 -220px;border-radius:50%;background:repeating-conic-gradient(from 0deg,rgba(255,214,120,.55) 0 9deg,rgba(255,214,120,0) 9deg 22deg);-webkit-mask:radial-gradient(circle,#000 18%,transparent 68%);mask:radial-gradient(circle,#000 18%,transparent 68%);opacity:0;transform:scale(.4);pointer-events:none}' +
      '.gift-ov.lit .gift-rays{opacity:1;transform:scale(1);transition:opacity .6s,transform .9s cubic-bezier(.3,1.3,.5,1);animation:gfSpin 14s linear infinite}' +
      '.gift-ov.lit.lose .gift-rays{opacity:.3}' +
      '@keyframes gfSpin{to{rotate:360deg}}' +
      /* the reward card */
      '.gift-foot{margin-top:auto;padding:0 24px 30px;text-align:center;font-size:11.5px;color:#9a7444;line-height:1.5}' +
      /* confetti */
      '.gift-conf{position:absolute;top:-12px;width:8px;height:12px;border-radius:2px;z-index:4;pointer-events:none;animation:gfFall linear forwards}' +
      '@keyframes gfFall{to{transform:translate(var(--dx),900px) rotate(var(--r));opacity:.9}}' +
      '@media (prefers-reduced-motion:reduce){.wh-hub,.tb-box,.tb-lid,.gp-art,.gb-bulb,.gb-glint,.gift-big,.gift-card .gc-art,.gift-tap,.gift-rays,.rb-img{animation:none!important}}';
    document.head.appendChild(s);
  }

  /* ---------- which game ----------
     Each transaction gets one game, kept for that transaction: the gift basket
     or the wheel, half and half. Force one with ?game=basket or ?game=wheel. */
  var forceGame = new URLSearchParams(location.search).get('game');
  function gameFor(ref, s) {
    if (forceGame === 'basket' || forceGame === 'wheel') return forceGame;
    s.games = s.games || {};
    if (!s.games[ref]) { s.games[ref] = Math.random() < .5 ? 'basket' : 'wheel'; save(s); }
    return s.games[ref];
  }
  var COPY = {
    basket: { art: function () { return REAL ? '<img src="' + BOXDIR + 'box-idle.webp" alt="" style="width:100%;display:block">' : box3d('common'); }, title: 'You\u2019ve earned a gift box', sub: 'Tap it open to win airtime, cashback or a draw ticket.', go: 'Open', left: 'Gift boxes', noun: 'gift boxes' },
    wheel: { art: function () { return '<img src="' + IMG + 'wheel-sm.webp" alt="" style="width:100%;display:block">'; }, title: 'You\u2019ve earned a free spin', sub: 'Spin the wheel to win airtime, cashback or a draw ticket.', go: 'Spin', left: 'Spins', noun: 'spins' }
  };

  /* ---------- success page card ---------- */
  function card(o) {
    css();
    var s = load(), ref = (o && o.ref) || 'TX' + Date.now(), done = s.played[ref], g = COPY[gameFor(ref, s)];
    if (done) {
      var pz = prize(done.id) || PRIZES[PRIZES.length - 1];
      return '<div class="gift-card done' + (pz.kind === 'none' ? ' none' : '') + '" data-gift-ref="' + ref + '"><span class="gc-ico">' + ICO[pz.kind] + '</span><span><b>' +
        (pz.kind === 'none' ? 'No prize this time' : 'You won ' + (pz.win || pz.title)) + '</b><small>' + (done.code ? 'Ticket ' + done.code + ' \u00b7 ' : '') + pz.sub + '</small></span></div>';
    }
    if (s.plays >= DAILY) {
      return '<div class="gift-card done" data-gift-ref="' + ref + '"><span class="gc-art">' + g.art() + '</span><span><b>See you tomorrow</b><small>You have used all ' + DAILY + ' ' + g.noun + ' for today.</small></span></div>';
    }
    if (CAMPAIGN.on) return banner(ref, gameFor(ref, s));
    return '<button type="button" class="gift-card" data-gift-ref="' + ref + '" data-gift-open><span class="gc-art">' + g.art() + '</span><span><b>' + g.title + '</b><small>' + g.sub + '</small></span><span class="gc-go">' + g.go + '</span></button>';
  }
  function bind(root) {
    (root || document).querySelectorAll('[data-gift-open]').forEach(function (b) {
      b.onclick = function () {
        open({ ref: b.dataset.giftRef, onClose: function () { var w = document.createElement('div'); w.innerHTML = card({ ref: b.dataset.giftRef }); var n = w.firstChild; b.parentNode.replaceChild(n, b); bind(n.parentNode); } });
      };
    });
  }

  /* ---------- the game ---------- */
  function open(o) {
    css();
    var s = load(), game = o.game || gameFor(o.ref, s), isWheel = game === 'wheel';
    var ov = document.createElement('div');
    ov.className = 'gift-ov' + (isWheel ? ' is-wheel' : ' is-box');
    ov.setAttribute('role', 'dialog'); ov.setAttribute('aria-modal', 'true'); ov.setAttribute('aria-label', isWheel ? 'Spin the wheel' : 'Open your gift box');
    ov.innerHTML = '<button type="button" class="gift-x" aria-label="Close"><svg viewBox="0 0 24 24"><path d="M6 6l12 12M18 6 6 18"/></svg></button>' +
      (isWheel
        ? '<div class="gift-head"><span class="gift-kick">THANK YOU FOR USING M-PESA</span><h2>Spin the wheel</h2><p>Every segment is a chance to win.<br>Tap SPIN to try your luck.</p></div>' +
          '<div class="gift-stage"><div class="gift-rays"></div>' +
            '<button type="button" class="gift-wheel gift-big" aria-label="Spin the wheel">' + wheel() + '</button>' +
            '<span class="gift-tap"><i></i>Tap SPIN</span></div>'
        : '<div class="gift-head"><span class="gift-kick">THANK YOU FOR USING M-PESA</span><h2>Your gift box</h2><p>Tap it a few times to open.<br>Every tap can upgrade your gift.</p></div>' +
          '<div class="gift-stage"><div class="gift-rays"></div><div class="gift-tier-row"><span class="tb-tier">COMMON</span></div>' +
            '<button type="button" class="gift-big' + (REAL ? ' rb' : '') + '" aria-label="Tap the gift box">' + (REAL ? realBox() : box3d('common').replace('class="tb"', 'class="tb idle"')) + '<span class="tb-flash"></span></button>' +
            '<div class="tb-dots"><i></i><i></i><i></i></div><div class="tb-say">Tap! Tap!</div></div>') +
      '<div class="gift-foot">' + COPY[game].left + ' left today: <b class="gift-left">' + Math.max(0, DAILY - s.plays) + ' of ' + DAILY + '</b><br>Prizes are chosen at random. Not every ' + (isWheel ? 'spin wins' : 'box holds a prize') + '.</div>';
    document.body.scrollTop = 0;
    document.body.appendChild(ov);
    requestAnimationFrame(function () { ov.classList.add('on'); });
    var closed = false;
    function close() {
      if (closed) return; closed = true;
      ov.classList.remove('on');
      setTimeout(function () { ov.remove(); if (o.onClose) o.onClose(); }, 250);
    }
    ov.querySelector('.gift-x').onclick = close;
    var big = ov.querySelector('.gift-big'), picked = false, tapBox = null, rimg = big.querySelector('.rb-img');
    if (REAL && !isWheel) boxLoad().then(function () { if (!picked) boxPlay(rimg, 'idle').then(function (n) { rimg = n; }); }).catch(function () {});
    big.onclick = function () {
      if (picked) { if (tapBox) tapBox(); return; }
      picked = true;
      /* the prize is settled now; the basket or wheel only reveals it */
      var pz = draw(), st = load(), entry = { id: pz.id, at: Date.now(), game: game }, lose = pz.kind === 'none';
      if (pz.kind === 'ticket') entry.code = ticketCode();
      st.plays++; st.played[o.ref] = entry; st.history.unshift({ ref: o.ref, id: pz.id, at: entry.at, code: entry.code, game: game }); save(st);
      ov.classList.add('picked'); if (lose) ov.classList.add('lose');
      ov.querySelector('.gift-left').textContent = Math.max(0, DAILY - st.plays) + ' of ' + DAILY;
      if (isWheel) {
        ov.querySelector('.gift-head h2').textContent = 'Spinning\u2026';
        ov.querySelector('.gift-head p').innerHTML = 'Good luck!';
        spin(big.querySelector('.wh'), segOf(pz.id), function () {
          ov.classList.add('lit');
          setTimeout(function () { reveal(pz, entry); }, 700);
        });
        return;
      }
      /* the 3D gift box: tap it 3 times (it may upgrade), then tap to open */
      var tb = big.querySelector(REAL ? '.rb-in' : '.tb'), path = { common: ['common', 'common', 'common'], rare: ['common', 'rare', 'rare'], epic: ['common', 'rare', 'epic'] }[tierOf(pz)];
      var taps = 0, cur = 'common', say = ov.querySelector('.tb-say'), dots = ov.querySelectorAll('.tb-dots i'), pill = ov.querySelector('.tb-tier');
      ov.querySelector('.gift-head h2').textContent = 'Tap the gift box!';
      ov.querySelector('.gift-head p').innerHTML = 'Every tap can upgrade your gift.';
      function sparks(n) {
        for (var i = 0; i < n; i++) {
          var e = document.createElement('i'), a = Math.random() * Math.PI * 2, d = 90 + Math.random() * 70;
          e.className = 'tb-sp';
          e.style.setProperty('--dx', Math.cos(a) * d + 'px'); e.style.setProperty('--dy', Math.sin(a) * d * .8 - 20 + 'px'); e.style.setProperty('--s', (.6 + Math.random() * .8).toFixed(2));
          e.innerHTML = '<svg viewBox="-10 -10 20 20"><path d="' + SPARK + '" fill="' + ['#fff', '#ffe08a', '#ffd23f', '#fff6dc'][i % 4] + '"/></svg>';
          big.parentNode.appendChild(e); setTimeout(e.remove.bind(e), 800);
        }
      }
      function hit() {
        tb.classList.remove('idle', 'hit'); void tb.offsetWidth; tb.classList.add('hit');
        if (navigator.vibrate) navigator.vibrate(18);
      }
      function upgrade(t) {
        cur = t; if (!REAL) tb.setAttribute('style', TIERS[t].v); ov.setAttribute('data-tier', t);
        pill.textContent = TIERS[t].label + '!'; pill.classList.remove('pop'); void pill.offsetWidth; pill.classList.add('pop');
        var f = ov.querySelector('.tb-flash'); f.classList.remove('go'); void f.offsetWidth; f.classList.add('go');
        sparks(18);
        if (navigator.vibrate) navigator.vibrate([20, 40, 30]);
      }
      tapBox = function () {
        if (taps < 3) {
          taps++; hit(); sparks(7);
          dots[taps - 1].classList.add('on');
          if (path[taps - 1] !== cur) setTimeout(function () { upgrade(path[taps - 1]); }, 160);
          say.textContent = taps === 1 ? 'Tap! Tap!' : taps === 2 ? '1 more tap!' : 'Tap to open!';
          if (taps === 3) setTimeout(function () { say.classList.add('pulse'); tb.classList.add('ready'); }, 450);
          return;
        }
        /* open */
        tapBox = null; say.classList.remove('pulse'); say.textContent = ''; tb.classList.remove('ready');
        if (REAL) { openReal(pz, entry); return; }
        tb.classList.add('open'); sparks(22);
        ov.classList.add('lit');
        setTimeout(function () { reveal(pz, entry); }, 750);
      };
      /* realistic box: play the opening, then the glow loop, and raise the
         prize out of the box before the reward pop-up */
      function openReal(pz, entry) {
        var go = function () { ov.classList.add('lit'); setTimeout(function () { reveal(pz, entry); }, 400); };
        var p = boxLoad();
        if (!p) return go();
        p.then(function (m) {
          return boxPlay(rimg, 'open').then(function (n) {
            rimg = n;
            setTimeout(function () { ov.classList.add('lit'); sparks(22); }, m.open.ms * .5);
            setTimeout(function () {
              boxPlay(rimg, 'glow').then(function (n2) {
                rimg = n2; rise(m, pz);
                setTimeout(function () { reveal(pz, entry); }, 1500);
              });
            }, m.open.ms - 40);
          });
        }).catch(go);
      }
      function rise(m, pz) {
        var w = rimg.clientWidth, h = rimg.clientHeight, M = m.mouth, wrap = big.querySelector('.rb-pz'), el = big.querySelector('.rb-pzi');
        var cx = M.cx * w, cy = M.cy * h, rx = M.rx * w, ry = M.ry * h, sz = Math.min(rx * 1.05, 130);
        /* visible: everything above the opening's centre line, plus the
           opening itself; the front wall of the box hides the rest */
        wrap.style.clipPath = wrap.style.webkitClipPath = "path('M" + (-w) + ' ' + (-h) + 'H' + 2 * w + 'V' + cy + 'H' + (cx + rx) + 'A' + rx + ' ' + ry + ' 0 0 1 ' + (cx - rx) + ' ' + cy + 'H' + (-w) + "Z')";
        el.innerHTML = art3d(pz.kind);
        el.style.cssText = 'left:' + (cx - sz / 2) + 'px;top:' + (cy - sz / 2) + 'px;width:' + sz + 'px;height:' + sz + 'px;--from:' + sz * .9 + 'px;--to:' + -(sz * .8 + ry) + 'px';
        el.classList.add('go');
      }
      tapBox();
    };
    /* the reward pop-up: the prize pops out, bursts into sparkles and the
       sparkles sweep into a reward card that flips in */
    function reveal(pz, entry) {
      var lose = pz.kind === 'none', gp = document.createElement('div');
      /* the heading behind the pop-up still said "Spinning…" / "Tap the gift box!" */
      var h2 = ov.querySelector('.gift-head h2'), hp = ov.querySelector('.gift-head p');
      if (h2) h2.textContent = lose ? 'No prize this time' : 'You won!';
      if (hp) hp.textContent = '';
      var ribbon = '<svg class="gp-rib RIB" viewBox="0 0 46 26"><path d="M2 4L44 4L38 13L44 22L2 22Z" fill="#e2332f"/><path d="M2 4L44 4L42 7L2 7Z" fill="#ff8a80" opacity=".7"/></svg>';
      var amt = lose ? 'Not this time' : (pz.amt || '') + (pz.unit ? '<small>' + pz.unit + '</small>' : '');
      gp.className = 'gp' + (lose ? ' lose' : '');
      gp.innerHTML = '<div class="gp-halo"></div><div class="gp-ico">' + art3d(pz.kind) + '</div>' +
        Array.apply(null, Array(26)).map(function () { return '<i class="gp-sp"><svg viewBox="-10 -10 20 20"><path d="' + SPARK + '" fill="#ffe08a"/></svg></i>'; }).join('') +
        '<div class="gp-card" role="alertdialog" aria-live="polite">' + ribbon.replace('RIB', 'l') + ribbon.replace('RIB', 'r') +
          '<div class="gp-art">' + art3d(pz.kind) + '</div>' +
          '<div class="gp-am">' + (lose ? '\u1260\u121a\u1240\u1325\u1208\u12cd \u130d\u1265\u12ed\u1275 \u12ed\u1233\u12ab\u120d\u12ce\u1275' : '\u12a5\u1295\u12b3\u1295 \u12f0\u1235 \u12a0\u1208\u12ce\u1275!') + '</div>' +
          '<div class="gp-t">' + (lose ? 'So close!' : 'Congratulations!') + '</div>' +
          '<div class="gp-amt">' + amt + '</div>' +
          '<div class="gp-lbl">' + (lose ? '' : pz.label || pz.title) + '</div>' +
          '<div class="gp-sub">' + pz.sub + '</div>' +
          (entry.code ? '<div class="gp-code">' + entry.code + '</div>' : '') +
          '<button type="button" class="gp-btn">' + (lose ? 'OK' : 'COLLECT') + '</button>' +
        '</div>';
      ov.appendChild(gp);
      /* each sparkle flies out, then sweeps back in toward the card */
      gp.querySelectorAll('.gp-sp').forEach(function (e, i) {
        var a = i / 26 * Math.PI * 2 + Math.random() * .3, d = 110 + Math.random() * 80;
        e.style.setProperty('--dx', Math.cos(a) * d + 'px'); e.style.setProperty('--dy', Math.sin(a) * d + 'px');
        e.style.setProperty('--ex', Math.cos(a + 1.2) * 40 + 'px'); e.style.setProperty('--ey', 40 + Math.sin(a + 1.2) * 30 + 'px');
        e.style.setProperty('--s', (.7 + Math.random() * .9).toFixed(2));
        e.style.animationDelay = (.68 + Math.random() * .12) + 's';
      });
      requestAnimationFrame(function () { gp.classList.add('on'); });
      setTimeout(function () { gp.classList.add('card'); if (!lose) confetti(); }, 1150);
      gp.querySelector('.gp-btn').onclick = close;
      ov.classList.add('reveal');
    }
    function confetti() {
      if (window.matchMedia && matchMedia('(prefers-reduced-motion: reduce)').matches) return;
      var cols = ['#d0241e', '#1c9b52', '#f3b63f', '#2ec56d', '#e8343e', '#fff1c9'];
      for (var i = 0; i < 46; i++) {
        var c = document.createElement('i');
        c.className = 'gift-conf';
        c.style.left = Math.random() * 100 + '%';
        c.style.background = cols[i % cols.length];
        c.style.setProperty('--dx', (Math.random() * 120 - 60) + 'px');
        c.style.setProperty('--r', (Math.random() * 720 - 360) + 'deg');
        c.style.animationDuration = (1.6 + Math.random() * 1.6) + 's';
        c.style.animationDelay = Math.random() * 0.5 + 's';
        if (i % 3 === 0) { c.style.width = '7px'; c.style.height = '7px'; c.style.borderRadius = '50%'; }
        ov.appendChild(c);
      }
    }
  }

  /* Demo links: ?play=basket or ?play=wheel opens that game straight away
     (from the Rewards links in the flow panel), with today's plays reset. */
  var playNow = new URLSearchParams(location.search).get('play');
  /* ?play=banners: preview both festive banners (as they appear on a success page). */
  if (playNow === 'banners') {
    var show = function () {
      css();
      var st = load(); st.plays = 0; save(st);
      var w = document.createElement('div');
      w.className = 'gift-ov on gift-banprev';
      w.setAttribute('role', 'dialog'); w.setAttribute('aria-label', 'Banner preview');
      w.innerHTML = '<button type="button" class="gift-x" aria-label="Close"><svg viewBox="0 0 24 24"><path d="M6 6l12 12M18 6 6 18"/></svg></button>' +
        '<div class="gift-head"><span class="gift-kick">SUCCESS PAGE BANNERS</span><h2>\u12e8\u1308\u1293 \u12a0\u1263\u1275 campaign</h2><p>Shown after a transaction while the campaign runs.<br>Tap a banner to play.</p></div>' +
        '<div class="gbp-list"><div class="gbp-k">Lucky Gift</div>' + banner('PREVB' + Date.now(), 'basket') + '<div class="gbp-k">Lucky Spin</div>' + banner('PREVW' + Date.now(), 'wheel') + '</div>';
      var stl = document.createElement('style');
      stl.textContent = '.gift-banprev .gbp-list{padding:8px 18px 0;display:flex;flex-direction:column;gap:10px}.gift-banprev .gbp-k{margin-top:8px;font-size:11px;font-weight:800;letter-spacing:1px;color:#6b7280;text-transform:uppercase}';
      w.appendChild(stl);
      document.body.appendChild(w);
      w.querySelector('.gift-x').onclick = function () { w.remove(); };
      w.querySelectorAll('[data-gift-open]').forEach(function (b) {
        b.onclick = function () { open({ ref: b.dataset.giftRef, game: b.querySelector('img') ? 'wheel' : 'basket' }); };
      });
    };
    if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', show); else setTimeout(show, 0);
  }
  if (playNow === 'basket' || playNow === 'wheel') {
    var go = function () { var st = load(); st.plays = 0; save(st); open({ ref: 'DEMO' + Date.now(), game: playNow }); };
    if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', go); else setTimeout(go, 0);
  }
  return { card: card, bind: bind, open: open, PRIZES: PRIZES, history: function () { return load().history; } };
})();
