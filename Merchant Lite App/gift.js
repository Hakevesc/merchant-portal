/* ==========================================================================
   Merchant rewards: a daily goal with three steps.
   Each sale moves the merchant towards the next goal; a goal earns a play, and
   a later goal earns a better one (Gift, Lucky, Mega). The play is a gift box
   or a spin of the wheel, whichever the portal's Reward Games page is set to.
   Every play wins, and prizes are paid at once: there is nothing to claim.

   The prize is drawn BEFORE the animation (in production: on the server); the
   game only reveals it.

   Use:  GIFT.card({ ref, from }) -> goal progress for a success page
         GIFT.bind(root)          -> opens the game there when a goal is reached
         GIFT.goal()              -> the goal card's words and bar (home, Rewards)
         GIFT.addSale(ref, from)  -> counts one sale, once per reference
         GIFT.play(ref)           -> opens an earned box or spin
   Demo: ?gift=<prize id> forces a prize, ?gift=reset starts the day again,
         ?use=basket|wheel switches the game, ?play=basket|wheel&tier=common|
         rare|epic opens a game straight away.
   ========================================================================== */
var GIFT = (function () {
  var KEY = 'gift_state_v2', CKEY = 'gift_config_v2', Q = new URLSearchParams(location.search);

  /* chance: percent for the Gift, Lucky and Mega level; each column adds up to
     100. These are the defaults: the portal's Reward Games page changes them.
     In production this lives on the server, with stock and budget limits. */
  var PRIZES = [
    { id: 'air10', amt: '10', unit: 'ETB', label: 'Airtime', kind: 'airtime', chance: [25, 25, 10], title: '10 ETB airtime', done: 'Added to your M-PESA line.' },
    { id: 'air25', amt: '25', unit: 'ETB', label: 'Airtime', kind: 'airtime', chance: [0, 8, 20], title: '25 ETB airtime', done: 'Added to your M-PESA line.' },
    { id: 'data', amt: '100', unit: 'MB', label: 'Data bundle', kind: 'data', chance: [15, 18, 20], title: '100 MB data bundle', win: 'a 100 MB data bundle', done: 'Active on your M-PESA line for 7 days.' },
    { id: 'cash20', amt: '20', unit: 'ETB', label: 'Cashback', kind: 'cash', chance: [3, 7, 15], title: '20 ETB cashback', done: 'Paid into your working account.' },
    { id: 'cash100', amt: '100', unit: 'ETB', label: 'Cashback', kind: 'cash', chance: [0, 1, 4], title: '100 ETB cashback', done: 'Paid into your working account.' },
    { id: 'ticket', amt: '1', unit: 'TICKET', label: 'Monday 100,000 ETB draw', kind: 'ticket', chance: [20, 16, 15], title: 'Monday draw ticket', win: 'a Monday draw ticket', done: 'You are in Monday\u2019s 100,000 ETB draw.' },
    { id: 'points', amt: '50', unit: 'PTS', label: 'Loyalty points', kind: 'points', chance: [35, 20, 6], title: '50 loyalty points', done: 'Added to your loyalty balance.' },
    { id: 'fee', amt: 'FREE', unit: '', label: 'Next transaction fee', kind: 'fee', chance: [2, 5, 10], title: 'Free next transaction', win: 'a free next transaction', done: 'The fee is removed from your next transaction.' }
  ];

  /* ---------- settings from the portal's Reward Games page ----------
     Kept in this browser (localStorage) for the prototype.
     steps: how far one transaction moves the goal; 0 does not count. */
  var SOURCES = [
    { id: 'payment', label: 'Customer payment', steps: 1, from: ['Customer payment'] },
    { id: 'airtime', label: 'Airtime sale', steps: 1, from: ['Airtime sold'] },
    { id: 'package', label: 'Package sale', steps: 1, from: ['Package sold'] },
    { id: 'deposit', label: 'Pay to mobile number', steps: 0, from: ['Deposit successful'] },
    { id: 'withdraw', label: 'Withdrawal', steps: 0, from: ['Withdrawal successful'] },
    { id: 'bank', label: 'Send to bank', steps: 0, from: ['Sent to bank'] },
    { id: 'dstv', label: 'DStv payment', steps: 0, from: ['Payment successful'] },
    { id: 'credit', label: 'Credit payment and repayment', steps: 0, from: ['Credit payment', 'Loan repayment'] }
  ];
  var SIZE = 'small';   /* the sample shop; in production set from each shop's usual sales */
  var DEFAULTS = PRIZES.map(function (p) { return Object.assign({}, p); });
  function defaults() {
    var c = { game: 'basket', free: true, goals: { small: [3, 6, 9], medium: [10, 20, 30], large: [20, 40, 60] }, earn: {}, prizes: {} };
    DEFAULTS.forEach(function (p) { c.prizes[p.id] = { on: true, amt: p.amt, chance: p.chance.slice() }; });
    SOURCES.forEach(function (x) { c.earn[x.id] = x.steps; });
    return c;
  }
  function config() {
    try { return Object.assign(defaults(), JSON.parse(localStorage.getItem(CKEY) || '{}')); } catch (e) { return defaults(); }
  }
  function saveConfig(c) { try { localStorage.setItem(CKEY, JSON.stringify(c)); } catch (e) {} }
  var CFG = config();
  if (Q.get('use') === 'basket' || Q.get('use') === 'wheel') { CFG.game = Q.get('use'); saveConfig(CFG); }
  PRIZES.forEach(function (p) {
    var c = CFG.prizes[p.id];
    if (/^\d+$/.test(p.amt) && c.amt !== p.amt) ['title', 'win'].forEach(function (k) { if (p[k]) p[k] = p[k].replace(p.amt, c.amt); });
    p.amt = c.amt; p.chance = c.on ? c.chance : [0, 0, 0];
  });
  var GOALS = CFG.goals[SIZE], LEVEL = ['common', 'rare', 'epic'];

  /* ---------- state ----------
     boxes: every play earned; it is used once its reference is in played.
     seen: every sale counted, so the same sale never counts twice. */
  function today() { var d = new Date(); return d.getFullYear() + '-' + (d.getMonth() + 1) + '-' + d.getDate(); }
  function load() {
    var s = null;
    try { s = JSON.parse(localStorage.getItem(KEY) || 'null'); } catch (e) {}
    if (!s) s = { day: today(), steps: 0, boxes: [], played: {}, history: [], seen: {}, shown: {} };
    if (s.day !== today()) { s.day = today(); s.steps = 0; }
    return s;
  }
  /* localStorage, so the portal (another tab) sees the same rewards */
  function save(s) { try { localStorage.setItem(KEY, JSON.stringify(s)); } catch (e) {} }
  var demo = Q.get('gift');
  if (demo === 'reset') { try { localStorage.removeItem(KEY); } catch (e) {} demo = null; }

  function stepsFor(from) {
    var x = SOURCES.filter(function (q) { return q.from.indexOf(from) > -1; })[0];
    return x ? CFG.earn[x.id] : 0;
  }
  function addBox(s, ref, tier, from) {
    if (!s.played[ref] && !s.boxes.some(function (b) { return b.ref === ref; })) s.boxes.push({ ref: ref, tier: tier, from: from, at: Date.now() });
  }
  /* returns { before, after, box }: box is the reference of the best play this sale earned */
  function addSale(ref, from) {
    var s = load(), n = stepsFor(from);
    if (s.seen[ref]) return s.seen[ref];
    if (!n) return null;
    var x = s.seen[ref] = { before: s.steps, after: s.steps + n, day: s.day };
    s.steps = x.after;
    GOALS.forEach(function (g, i) {
      if (x.before < g && x.after >= g) { x.box = 'GOAL-' + s.day + '-' + (i + 1); addBox(s, x.box, LEVEL[i], 'Daily goal, ' + g + ' sales'); }
    });
    save(s); return x;
  }
  function waiting() { var s = load(); return s.boxes.filter(function (b) { return !s.played[b.ref]; }); }
  function freeReady() { return CFG.free && !load().boxes.some(function (b) { return b.ref === 'FREE-' + today(); }); }
  function claimFree() {
    var s = load(), ref = 'FREE-' + today();
    if (!freeReady()) return null;
    addBox(s, ref, 'common', 'Free every day'); save(s); return ref;
  }
  function rewardRef() {
    var c = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789', r = 'GB';
    for (var i = 0; i < 8; i++) r += c[Math.floor(Math.random() * c.length)];
    return r;
  }
  function ticketCode() { return 'MW-' + (10000 + Math.floor(Math.random() * 89999)); }
  function status(h) { return prize(h.id).kind === 'ticket' ? 'draw' : 'paid'; }

  /* a day under way, for showing the Rewards page */
  function samples() {
    var s = load(), day = 864e5, now = Date.now();
    s.steps = GOALS[1] + 1; s.day = today(); s.boxes = s.boxes.filter(function (b) { return !/^GOAL|^FREE/.test(b.ref); });
    addBox(s, 'GOAL-' + s.day + '-2', 'rare', 'Daily goal, ' + GOALS[1] + ' sales');
    s.history = s.history.filter(function (h) { return !/^SAMPLE/.test(h.ref); });
    [['air10', .1, 0], ['cash20', 1.1, 2], ['ticket', 1.3, 1], ['data', 2.1, 1], ['points', 2.4, 0], ['fee', 3.2, 2], ['cash100', 4.1, 2]].forEach(function (x, i) {
      var p = prize(x[0]), h = { ref: 'SAMPLE' + i, id: p.id, at: now - x[1] * day, tier: LEVEL[x[2]], from: 'Daily goal, ' + GOALS[x[2]] + ' sales', game: CFG.game, rwd: rewardRef(), title: p.title };
      if (p.kind === 'ticket') h.code = ticketCode();
      s.history.push(h);
    });
    s.history.sort(function (a, b) { return b.at - a.at; });
    save(s);
  }

  function draw(tier) {
    var forced = demo && prize(demo), l = LEVEL.indexOf(tier);
    if (forced) return forced;
    var on = PRIZES.filter(function (p) { return p.chance[l] > 0; }), roll = Math.random() * on.reduce(function (t, p) { return t + p.chance[l]; }, 0);
    for (var i = 0; i < on.length; i++) { roll -= on[i].chance[l]; if (roll < 0) return on[i]; }
    return on[on.length - 1];
  }
  function prize(id) { return PRIZES.filter(function (p) { return p.id === id; })[0]; }

  /* ---------- the gift box ----------
     A flat, square cartoon box. All colours come from CSS variables: Gift is
     red, Lucky is green, Mega is white. The wheel uses the same colours.
     b/bs/bd: front, side, dark edge. l/ls: lid. r/rs: ribbon. */
  var TIERS = {
    common: { label: 'Gift', v: '--b:#e8343e;--bs:#c9222d;--bd:#8f1119;--l:#f4545c;--ls:#d62a35;--r:#ffffff;--rs:#cfd8d3' },
    rare: { label: 'Lucky', v: '--b:#1fa856;--bs:#178a46;--bd:#0b4f28;--l:#36c26f;--ls:#1b974d;--r:#ffffff;--rs:#cfd8d3' },
    epic: { label: 'Mega', v: '--b:#eef2f0;--bs:#d3dcd7;--bd:#6d8577;--l:#ffffff;--ls:#d9e1dd;--r:#e8343e;--rs:#bd1f2a' }
  };
  /* confetti floating around the box: x, y, turn, colour, shape (r strip, c dot, s curl) */
  var BITS = [
    [-14, 58, 24, 0, 'r'], [22, 2, -30, 1, 's'], [66, -4, 0, 0, 'c'], [172, -2, 0, 2, 'c'], [220, 4, -42, 0, 'r'],
    [254, 60, -25, 2, 's'], [-22, 118, 0, 1, 'c'], [-10, 170, -20, 3, 'r'], [262, 118, 0, 0, 'c'], [250, 168, 28, 2, 'r']
  ];
  function bits() {
    var cols = ['#ffc928', '#e8343e', '#5fd693', '#ff8f86'];
    return '<g class="tb-cf">' + BITS.map(function (b, i) {
      var c = cols[b[3]];
      return '<g transform="translate(' + b[0] + ' ' + b[1] + ') rotate(' + b[2] + ')"><g style="animation-delay:-' + (i * .37 % 3).toFixed(2) + 's">' +
        (b[4] === 'r' ? '<rect x="-4" y="-7" width="8" height="14" rx="2" fill="' + c + '"/>' : b[4] === 'c' ? '<circle r="4.5" fill="' + c + '"/>' :
          '<path d="M-9 3Q-5 -7 0 0T9 -3" fill="none" stroke="' + c + '" stroke-width="4" stroke-linecap="round"/>') + '</g></g>';
    }).join('') + '</g>';
  }
  /* The box is a drawing, but every edge is worked out from a real box seen
     from the front and a little above, so the lid can swing open on its back
     hinge and still look right at every angle.
     th: lid angle in degrees, bu: how far the sides bulge (0 to 1). */
  var CA = Math.cos(.419), SA = Math.sin(.419);
  function boxGeo(th, bu) {
    var W = 66, H = 118, D = 50, LW = 72, LD = 57, LT = 126, LB = 98, a = th * Math.PI / 180, ca = Math.cos(a), sa = Math.sin(a), o = {};
    function n(v) { return v.toFixed(1); }
    function pr(x, y, z) { var k = 620 / (620 - z * CA - y * SA); return [120 + x * k, 190 + (z * SA - y * CA) * k]; }
    function lid(x, y, z) { var dy = y - H, dz = z + D; return pr(x, H + dy * ca + dz * sa, -D + dz * ca - dy * sa); }
    function area(p) { return p.reduce(function (t, q, i) { var w = p[(i + 1) % p.length]; return t + q[0] * w[1] - w[0] * q[1]; }, 0); }
    /* polygon with soft corners */
    function poly(p, rad) {
      return p.map(function (q, i) {
        var b = p[(i + p.length - 1) % p.length], c = p[(i + 1) % p.length];
        function to(m) { var l = Math.hypot(m[0] - q[0], m[1] - q[1]) || 1, d = Math.min(rad, l / 2) / l; return n(q[0] + (m[0] - q[0]) * d) + ' ' + n(q[1] + (m[1] - q[1]) * d); }
        return (i ? 'L' : 'M') + to(b) + 'Q' + n(q[0]) + ' ' + n(q[1]) + ' ' + to(c);
      }).join('') + 'Z';
    }
    function flat(f, y, w, d, w2) { w2 = w2 || w; return [f(-w, y, -d), f(w2, y, -d), f(w2, y, d), f(-w, y, d)]; }
    /* body */
    var tl = pr(-W, H, D), tr = pr(W, H, D), br = pr(W, 0, D), bl = pr(-W, 0, D), b = 26 * bu, my = (tl[1] + bl[1]) / 2 + 8;
    o.F = 'M' + n(tl[0]) + ' ' + n(tl[1]) + 'L' + n(tr[0]) + ' ' + n(tr[1]) + 'Q' + n((tr[0] + br[0]) / 2 + b) + ' ' + n(my) + ' ' + n(br[0]) + ' ' + n(br[1] - 13) + 'Q' + n(br[0] - .5) + ' ' + n(br[1]) + ' ' + n(br[0] - 14) + ' ' + n(br[1]) +
      'Q120 ' + n(br[1] + 5) + ' ' + n(bl[0] + 14) + ' ' + n(bl[1]) + 'Q' + n(bl[0] + .5) + ' ' + n(bl[1]) + ' ' + n(bl[0]) + ' ' + n(bl[1] - 13) + 'Q' + n((tl[0] + bl[0]) / 2 - b) + ' ' + n(my) + ' ' + n(tl[0]) + ' ' + n(tl[1]) + 'Z';
    var f1 = pr(-16, H, D), f2 = pr(16, H, D), f3 = pr(16, 0, D), f4 = pr(-16, 0, D);
    o.R = 'M' + n(f1[0]) + ' ' + n(f1[1]) + 'L' + n(f2[0]) + ' ' + n(f2[1]) + 'Q' + n(f2[0] + b * .25) + ' ' + n(my) + ' ' + n(f3[0]) + ' ' + n(f3[1] + 2) + 'L' + n(f4[0]) + ' ' + n(f4[1] + 2) + 'Q' + n(f1[0] - b * .25) + ' ' + n(my) + ' ' + n(f1[0]) + ' ' + n(f1[1]) + 'Z';
    /* the opening: rim and inside */
    o.M = poly(flat(pr, H, W, D), 5); o.I = poly(flat(pr, H, W - 5, D - 5), 3);
    /* lid */
    var t = flat(lid, LT, LW, LD), u = flat(lid, LB, LW, LD), fr = [t[3], t[2], u[2], u[3]], none = 'M0 0';
    o.up = area(t) > 0; var lip = area(fr) > 0;
    o.T = o.up ? poly(t, 8) : none;
    o.H = o.up ? poly([t[0], t[1], t[2], u[2], u[3], t[3]], 7) : none;
    o.V = o.up ? poly([lid(-17, LT, -LD), lid(17, LT, -LD), lid(17, LT, LD), lid(-17, LT, LD)], .1) : none;
    o.X = o.up ? poly([lid(-LW, LT, -13), lid(LW, LT, -13), lid(LW, LT, 13), lid(-LW, LT, 13)], .1) : none;
    o.L = lip ? poly(fr, 7) : none;
    o.K = lip ? poly([lid(-17, LT, LD), lid(17, LT, LD), lid(17, LB, LD), lid(-17, LB, LD)], .1) : none;
    o.U = o.up ? none : poly(u, 7);
    o.P = o.up ? none : poly(flat(lid, LT - 3, LW - 5, LD - 5), 4);
    var c = lid(0, LT, 0);
    o.bow = [c[0], c[1], Math.cos(a - .419) / CA];
    return o;
  }
  /* Flat colour only: each face is one tone from the tier, with one darker
     tone down the right side and one under the lid. */
  function box2d(tier) {
    var c = 'bx' + (++uid), G = boxGeo(0, 0);
    function f(v) { return ' style="fill:var(--' + v + ')"'; }
    function face(k, p) { return '<path data-d="' + k + '" d="' + G[k] + '"' + p + '/>'; }
    var LOOP = 'M2 -5C14 -36 42 -56 62 -46C82 -35 72 -5 46 4C30 9 12 8 2 5Z', HOLE = 'M17 -9C28 -28 45 -40 56 -34C66 -28 58 -14 43 -8C34 -5 24 -6 17 -9Z', TAIL = 'M0 2C14 8 27 20 35 41L24 38L17 48C15 31 8 17 -4 9Z';
    function side(flip) {
      return '<g' + (flip ? ' transform="scale(-1 1)"' : '') + '><path d="' + TAIL + '"' + f('rs') + '/><g class="tb-loop"><path d="' + LOOP + '"' + f('r') + '/><path d="' + HOLE + '"' + f('rs') + '/></g></g>';
    }
    return '<span class="tb" style="' + TIERS[tier || 'common'].v + '"><svg viewBox="0 0 240 230" aria-hidden="true">' +
      '<defs><clipPath id="' + c + '">' + face('F', '') + '</clipPath><clipPath id="' + c + 'l">' + face('L', '') + '</clipPath></defs>' +
      '<ellipse class="tb-sha" cx="120" cy="211" rx="94" ry="9" fill="#000" opacity=".16"/>' + bits() +
      '<g class="tb-box">' +
        '<g class="tb-back"></g>' +                                            /* the open lid moves in here */
        face('M', f('l')) + face('I', f('bd')) +
        '<g class="tb-prize"></g>' +
        /* front wall */
        face('F', f('b')) +
        '<g clip-path="url(#' + c + ')"><path d="M172 60H260V230H164Z"' + f('bs') + '/>' + face('R', f('r')) +
          '<g class="tb-ao"><path d="M20 90H101V122H20ZM139 90H220V122H139Z"' + f('bd') + ' fill-opacity=".45"/><path d="M101 90H139V122H101Z"' + f('rs') + '/></g></g>' +
        '<path d="M58 138L59.500 162" fill="none" stroke="#fff" stroke-width="6" stroke-linecap="round" opacity=".5"/>' +
        '<g class="tb-lid"><g class="tb-lidp">' +
          face('U', f('l')) + face('P', f('bs')) +                             /* its inside, once open */
          face('H', f('b')) + face('T', f('l')) + face('X', f('r')) + face('V', f('r')) + face('L', f('b')) +
          '<g clip-path="url(#' + c + 'l)"><path d="M182 -120H270V230H182Z"' + f('ls') + '/></g>' + face('K', f('r')) +
          '</g><g class="tb-bow" transform="translate(' + G.bow[0] + ' ' + G.bow[1].toFixed(1) + ')">' + side() + side(true) +
            '<rect x="-13" y="-12" width="26" height="23" rx="9"' + ' style="fill:var(--r);stroke:var(--rs)" stroke-width="2.500"/>' +
          '</g></g>' +
      '</g></svg></span>';
  }
  /* Moves the box: idle breathing, then the opening. Every pose is worked out from the time, so a slow phone
     drops frames but never the timing. POP: when the lid lets go. */
  var POP = .44;
  function boxRig(tb) {
    var q = function (x) { return tb.querySelector(x); }, paths = [].slice.call(tb.querySelectorAll('[data-d]')), box = q('.tb-box'), back = q('.tb-back'), lid = q('.tb-lid'), bow = q('.tb-bow'), prizeG = q('.tb-prize'), sha = q('.tb-sha'), ao = q('.tb-ao'), loops = tb.querySelectorAll('.tb-loop');
    var still = window.matchMedia && matchMedia('(prefers-reduced-motion: reduce)').matches, mode = 'idle', from = 0, last = '', behind = false;
    function clamp(v) { return Math.max(0, Math.min(1, v)); }
    function hump(t, a, d) { return Math.sin(Math.PI * clamp((t - a) / d)); }
    function ring(t, f, d) { return Math.exp(-d * t) * Math.cos(6.283 * f * t); }
    function pose(m, t) {
      var p = { sx: 1, sy: 1, rot: 0, dy: 0, th: 0, bu: 0, bs: 1, br: 0, lp: 0 }, e, u, v;
      if (m === 'idle') {
        e = Math.sin(t * 2.6); p.sy = 1 + .018 * e; p.sx = 1 - .012 * e; p.lp = 3 * Math.sin(t * 2.6 - .9); p.br = Math.sin(t * 1.3) * 1.5;
        /* now and then the lid lifts, as if something wants out */
        u = t % 3.4; p.th = 7 * hump(u, 2.4, .22) + 5 * hump(u, 2.66, .2); p.rot = 1.6 * hump(u, 2.4, .22) - 1.4 * hump(u, 2.66, .2);
      } else {
        /* wind up: pressed flat, sides bulging */
        e = clamp(t / (POP - .08)); e = e * e * (3 - 2 * e); u = t - POP;
        if (u < 0) { p.sy = 1 - .26 * e; p.sx = 1 + .17 * e; p.bu = e; p.rot = Math.sin(t * 75) * 1.5 * e; p.bs = 1 - .22 * e; p.lp = -10 * e; p.pz = -1; }
        else {
          /* let go: the box springs tall, the lid flies back past its rest and settles */
          v = ring(u, 2.4, 4.2); p.sy = 1 - .26 * v; p.sx = 1 + .17 * v; p.bu = Math.exp(-16 * u); p.dy = -18 * hump(u, .02, .34);
          p.th = 104 * (1 - ring(u, 1.35, 5)); p.bs = 1 + .5 * Math.exp(-7 * u); p.lp = 18 * Math.exp(-6 * u); p.pz = u;
        }
      }
      return p;
    }
    function draw(p) {
      var G = boxGeo(p.th, p.bu), key = p.th.toFixed(1) + '|' + p.bu.toFixed(2);
      if (key !== last) { last = key; paths.forEach(function (e) { e.setAttribute('d', G[e.getAttribute('data-d')]); }); }
      /* once we see under the lid it is behind the box, with its bow behind it */
      if (behind === G.up) { behind = !G.up; (behind ? back : box).appendChild(lid); lid.insertBefore(bow, behind ? lid.firstChild : null); }
      box.setAttribute('transform', 'translate(120 ' + (206 + p.dy).toFixed(2) + ') rotate(' + p.rot.toFixed(2) + ') scale(' + p.sx.toFixed(4) + ' ' + p.sy.toFixed(4) + ') translate(-120 -206)');
      bow.setAttribute('transform', 'translate(' + G.bow[0].toFixed(1) + ' ' + G.bow[1].toFixed(1) + ') rotate(' + p.br.toFixed(2) + ') scale(1 ' + Math.max(.02, G.bow[2] * p.bs).toFixed(3) + ')');
      loops.forEach(function (l) { l.setAttribute('transform', 'rotate(' + (-p.lp).toFixed(2) + ')'); });
      var h = 1 + p.dy / 70; sha.setAttribute('transform', 'translate(120 211) scale(' + (p.sx * h).toFixed(3) + ' ' + h.toFixed(3) + ') translate(-120 -211)');
      ao.setAttribute('opacity', clamp(1 - p.th / 22).toFixed(2));
      if (p.pz === undefined || p.pz < 0) { prizeG.setAttribute('opacity', 0); return; }
      /* the prize jumps out, overshoots and hangs in front of the open lid */
      var w = Math.max(0, p.pz - .03), k = 1 - ring(w, 1.05, 4.2), z = .3 + .7 * clamp(k) + .08 * Math.max(0, k - 1);
      prizeG.setAttribute('opacity', w > 0 ? 1 : 0);
      prizeG.setAttribute('transform', 'translate(120 ' + (150 - 122 * k + Math.sin(w * 3) * 2).toFixed(2) + ') rotate(' + (-16 * Math.exp(-3 * w) * Math.sin(9 * w)).toFixed(2) + ') scale(' + z.toFixed(3) + ' ' + (z * (1 + .22 * Math.exp(-6 * w))).toFixed(3) + ') translate(-54 -54)');
    }
    function go(m) { mode = m; from = performance.now(); if (still) draw(pose(m, m === 'open' ? 9 : 0)); }
    function tick() {
      if (!tb.isConnected) return;
      var t = (performance.now() - from) / 1000;
      if (mode === 'open' && t > 4) return;
      draw(pose(mode, t)); requestAnimationFrame(tick);
    }
    go('idle'); if (!still) requestAnimationFrame(tick);
    return { open: function () { go('open'); }, at: function (m, t) { draw(pose(m, t)); } };
  }
  /* small shapes shared by the two bursts */
  function starPath(g, R, inner) {
    g.beginPath();
    for (var n = 0; n < 10; n++) { var q = n * .6283 - 1.5708, m = n % 2 ? R * inner : R; g[n ? 'lineTo' : 'moveTo'](Math.cos(q) * m, Math.sin(q) * m); }
    g.closePath();
  }
  function drawStar(g, R, c) { g.fillStyle = g.strokeStyle = c; g.lineJoin = 'round'; g.lineWidth = R * .4; starPath(g, R, .5); g.stroke(); g.fill(); }
  function drawCoin(g, R, sp) {
    var w = Math.cos(sp), k = Math.max(.12, Math.abs(w));
    g.fillStyle = '#b87400'; g.beginPath(); g.ellipse(R * .22 * (w < 0 ? -1 : 1), 0, R * k, R, 0, 0, 6.29); g.fill();
    g.fillStyle = '#ffc928'; g.beginPath(); g.ellipse(0, 0, R * k, R, 0, 0, 6.29); g.fill();
    g.strokeStyle = '#fff0b0'; g.lineWidth = 1.6; g.beginPath(); g.ellipse(0, 0, R * k * .64, R * .64, 0, 0, 6.29); g.stroke();
  }
  /* what flies out of the box: paper strips, stars, and coins for a cash prize */
  function fountain(ov, tb, cash) {
    if (window.matchMedia && matchMedia('(prefers-reduced-motion: reduce)').matches) return;
    var cv = document.createElement('canvas'); cv.className = 'tb-fx'; ov.appendChild(cv);
    var W = cv.clientWidth, H = cv.clientHeight, dpr = Math.min(2, window.devicePixelRatio || 1), g = cv.getContext('2d'), o = ov.getBoundingClientRect(), b = tb.getBoundingClientRect(), k = b.width / 240;
    cv.width = W * dpr; cv.height = H * dpr;
    var cx = b.left - o.left + 120 * k, top = b.top - o.top + 78 * k, ps = [], i, t0 = performance.now();
    var COL = ['#ffffff', '#ffc928', '#5fd693', '#ff6a5e', '#ffe27a'];
    for (i = 0; i < 30; i++) {
      var a = -1.571 + (Math.random() + Math.random() - 1) * 1.05, v = 520 + Math.random() * 760;
      ps.push({ x: (Math.random() - .5) * 90 * k, vx: Math.cos(a) * v, vy: Math.sin(a) * v, d: Math.random() * .16, s: i % 5 < 3 ? 'p' : cash && i % 5 === 3 ? 'c' : 's', r: 5 + Math.random() * 5, rot: Math.random() * 6, vr: Math.random() * 14 - 7, c: COL[i % 5 ? i % 4 : 4] });
    }
    function frame() {
      if (!cv.isConnected) return;
      var t = (performance.now() - t0) / 1000;
      g.setTransform(dpr, 0, 0, dpr, 0, 0); g.clearRect(0, 0, W, H);
      if (t > 3) { cv.remove(); return; }
      ps.forEach(function (p) {
        var u = t - p.d; if (u < 0) return;
        var e = (1 - Math.exp(-1.5 * u)) / 1.5, y = top + p.vy * e + 560 * u * u * (p.s === 'p' ? .62 : 1);
        if (y > H + 30) return;
        g.globalAlpha = 1; g.save(); g.translate(cx + p.x + p.vx * e, y); g.rotate(p.rot + p.vr * u);
        if (p.s === 'c') drawCoin(g, p.r + 4, p.rot + p.vr * 1.4 * u); else if (p.s === 's') drawStar(g, p.r, p.c);
        else { g.scale(1, Math.cos(p.rot + u * 11)); g.fillStyle = p.c; g.fillRect(-p.r * .55, -p.r, p.r * 1.1, p.r * 2); }
        g.restore();
      });
      g.globalAlpha = 1; requestAnimationFrame(frame);
    }
    requestAnimationFrame(frame);
  }
  /* flat prize art for the box and the reward pop-up */
  function prizeArt(kind) {
    if (kind === 'cash') {
      var coins = '';
      for (var i = 0; i < 4; i++) {
        var y = 92 - i * 11;
        coins += '<path d="M24 ' + y + 'v8a32 11 0 0 0 64 0v-8z" fill="#c97800"/><ellipse cx="56" cy="' + y + '" rx="32" ry="11" fill="#ffc928" stroke="#b56a00" stroke-width="1.5"/><ellipse cx="56" cy="' + y + '" rx="21" ry="6.5" fill="none" stroke="#fff3b0" stroke-width="2" opacity=".8"/>';
      }
      return '<svg viewBox="0 0 120 120">' + coins +
        '<g transform="rotate(14 92 70)"><circle cx="92" cy="70" r="22" fill="#c97800"/><circle cx="90" cy="68" r="22" fill="#ffc928" stroke="#b56a00" stroke-width="1.5"/><circle cx="90" cy="68" r="15" fill="none" stroke="#fff3b0" stroke-width="2" opacity=".8"/><text x="90" y="73" text-anchor="middle" font-size="13" font-weight="900" fill="#a35a00" font-family="Switzer,Arial">ETB</text></g>' +
        '<path d="M34 50l2 5 5 2-5 2-2 5-2-5-5-2 5-2z M100 28l1.5 4 4 1.5-4 1.5-1.5 4-1.5-4-4-1.5 4-1.5z" fill="#fff"/></svg>';
    }
    if (kind === 'points') {
      var star = 'M60 10C63 10 65 12 66.5 15L76 36L99 39C105 40 107 47 103 51L86 67L90 90C91 96 85 100 80 97L60 86L40 97C35 100 29 96 30 90L34 67L17 51C13 47 15 40 21 39L44 36L53.5 15C55 12 57 10 60 10Z';
      return '<svg viewBox="0 0 120 120"><path d="' + star + '" fill="#d17a00" transform="translate(0 6)"/><path d="' + star + '" fill="#ffc928" stroke="#e8a000" stroke-width="2"/>' +
        '<path d="M44 44Q50 30 58 22" fill="none" stroke="#fff" stroke-width="6" stroke-linecap="round" opacity=".7"/><circle cx="48" cy="58" r="5" fill="#7a4300"/><circle cx="72" cy="58" r="5" fill="#7a4300"/><path d="M52 70Q60 77 68 70" fill="none" stroke="#7a4300" stroke-width="3.5" stroke-linecap="round"/></svg>';
    }
    /* everything else: a flat rounded badge with the prize icon */
    var col = kind === 'ticket' ? ['', '#ffb81f', '#b87400'] : kind === 'fee' ? ['', '#e8343e', '#8f1119'] : ['', '#1fa856', '#0b5a2c'];
    return '<svg viewBox="0 0 120 120">' +
      '<rect x="16" y="22" width="88" height="88" rx="26" fill="' + col[2] + '"/><rect x="16" y="14" width="88" height="88" rx="26" fill="' + col[1] + '"/>' +
      '<path d="M30 40Q32 26 48 24" fill="none" stroke="#fff" stroke-width="6" stroke-linecap="round" opacity=".6"/>' +
      '<g transform="translate(32 30) scale(2.35)" fill="none" stroke="#fff" stroke-width="2.1" stroke-linecap="round" stroke-linejoin="round">' + ICO[kind].replace(/<\/?svg[^>]*>/g, '') + '</g></svg>';
  }

  var SPARK = 'M0 -10Q1.6 -1.6 10 0Q1.6 1.6 0 10Q-1.6 1.6 -10 0Q-1.6 -1.6 0 -10Z';
  var uid = 0;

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
    var wire = '<span class="gb-wire"><svg viewBox="0 0 380 34" preserveAspectRatio="none"><path d="M0 8Q15 22 30 10T60 12T90 10T120 12T150 10T180 12T210 10T240 12T270 10T300 12T330 10T360 12T390 10" fill="none" stroke="#063a1e" stroke-width="1.5" opacity=".6"/>' + bulbs + '</svg></span>';
    var art = game === 'wheel' ? '<span class="gb-wh">' + wheel() + '</span>' : box2d('common');
    return '<button type="button" class="gift-ban" data-gift-ref="' + ref + '" data-gift-open aria-label="' + (game === 'wheel' ? CAMPAIGN.wheel : CAMPAIGN.box) + '">' + wire + '<span class="gb-glint"></span>' +
      '<span class="gb-txt"><span class="gb-am">' + CAMPAIGN.am + '</span><span class="gb-big">' + (game === 'wheel' ? CAMPAIGN.wheel : CAMPAIGN.box) + '</span><span class="gb-pill">' + CAMPAIGN.pill + '</span></span>' +
      '<span class="gb-art">' + art + (game === 'wheel' ? HAT : '') + '</span></button>';
  }

  /* ---------- the wheel ----------
     Flat colour only, like the box: the rim takes the level's colour. In the
     game it is larger than the phone and sits half below the screen, so only
     the top slices show under the pointer. Only prizes that level can win are
     on it; the most likely ones appear twice to fill the eight slices. */
  function slices(tier) {
    var l = LEVEL.indexOf(tier || 'common'), on = PRIZES.filter(function (p) { return p.chance[l] > 0; });
    if (demo && prize(demo) && on.indexOf(prize(demo)) < 0) on.push(prize(demo));
    var top = on.slice().sort(function (a, b) { return b.chance[l] - a.chance[l]; }), k = 0;
    while (on.length < 8) { var p = top[k++ % top.length]; on.splice((on.indexOf(p) + 4) % (on.length + 1), 0, p); }
    return on;
  }
  function sliceName(p) { return p.kind === 'airtime' ? 'Airtime ' + p.amt : p.kind === 'ticket' ? 'Draw ticket' : p.kind === 'fee' ? 'Free fee' : p.kind === 'points' ? p.amt + ' points' : p.amt + ' ' + p.unit; }
  function wheel(tier) {
    var R = 276, X = (R * Math.sin(Math.PI / 8)).toFixed(1), Y = (R * Math.cos(Math.PI / 8)).toFixed(1);
    var slice = 'M0 0L-' + X + ' -' + Y + 'A' + R + ' ' + R + ' 0 0 1 ' + X + ' -' + Y + 'Z';
    var segs = slices(tier).map(function (p, i) {
      return '<g transform="rotate(' + i * 45 + ')"><path d="' + slice + '" fill="' + ['#fff', '#e8343e', '#fff', '#1c9b52'][i % 4] + '"/>' +
        '<text y="-228" text-anchor="middle" font-size="24"font-weight="900" fill="' + (i % 2 ? '#fff' : '#16181d') + '" font-family="Switzer,Inter,Arial,sans-serif">' + sliceName(p) + '</text>' +
        prizeArt(p.kind).replace('<svg ', '<svg x="-46" y="-212" width="92" height="92" ') + '</g>';
    }).join(''), dots = '';
    for (var i = 0; i < 16; i++) dots += '<circle cy="-298" r="6.500" transform="rotate(' + (i * 22.5 + 11.25) + ')"/>';
    return '<span class="wh" style="' + TIERS[tier || 'common'].v + '">' +
      '<svg class="wh-rim" viewBox="-320 -320 640 640" aria-hidden="true"><circle r="319" style="fill:var(--bs)"/><circle r="312" style="fill:var(--b)"/><g style="fill:var(--r)">' + dots + '</g></svg>' +
      '<svg class="wh-disc" viewBox="-320 -320 640 640" aria-hidden="true">' + segs + '</svg>' +
      '<svg class="wh-hub" viewBox="-320 -320 640 640" aria-hidden="true">' +
        '<path class="wh-win" d="' + slice + '" fill="none" stroke="#ffc928" stroke-width="10" stroke-linejoin="round"/>' +
        '<g class="wh-btn"><circle r="66" fill="#fff"/><circle r="57" fill="#16181d"/>' +
          '<text y="10" text-anchor="middle" font-size="29" font-weight="900" fill="#fff" font-family="Switzer,Inter,Arial,sans-serif">SPIN</text></g></svg>' +
      '<svg class="wh-ptr" viewBox="0 0 60 76" aria-hidden="true"><path d="M30 74L9 38A25 25 0 1 1 51 38Z" fill="#ffc928" stroke="#16181d" stroke-width="4" stroke-linejoin="round"/><circle cx="30" cy="26" r="9" fill="#16181d"/></svg>' +
    '</span>';
  }
  /* Spin so segment i stops under the pointer. A swipe hands over its angle,
     direction and speed (deg per second), so the wheel carries on from the
     finger; a tap uses a normal spin. The pointer flicks on every peg. */
  function spin(wh, i, fling, done) {
    var disc = wh.querySelector('.wh-disc'), ptr = wh.querySelector('.wh-ptr');
    var a0 = fling.a || 0, dir = fling.dir || 1, v = Math.max(900, Math.min(2600, fling.v || 1500));
    var calm = window.matchMedia && matchMedia('(prefers-reduced-motion: reduce)').matches;
    var stop = (360 - i * 45) + (Math.random() * 2 - 1) * 15;
    var gap = (((stop - a0) * dir) % 360 + 360) % 360;
    var dist = gap + 360 * (calm ? 0 : v > 1900 ? 6 : v > 1300 ? 5 : 4);
    /* ease-out (power 4) starts at 4 x distance / time, so this keeps the swipe's speed */
    var DUR = calm ? 700 : Math.max(4200, Math.min(6400, 4 * dist / v * 1000));
    var t0 = performance.now(), lastEdge = Math.floor((a0 + 22.5) / 45);
    function tick(now) {
      var t = Math.max(0, Math.min(1, (now - t0) / DUR)), a = a0 + dir * dist * (1 - Math.pow(1 - t, 4));
      disc.style.transform = 'rotate(' + a + 'deg)';
      var edge = Math.floor((a + 22.5) / 45);
      if (edge !== lastEdge) {
        lastEdge = edge;
        var speed = 4 * Math.pow(1 - t, 3) * dist / DUR * 1000;
        ptr.style.setProperty('--kick', -dir * Math.max(8, Math.min(24, speed / 40)) + 'deg');
        ptr.classList.remove('kick'); void ptr.getBoundingClientRect(); ptr.classList.add('kick');
      }
      if (t < 1) requestAnimationFrame(tick);
      else {
        /* the wheel rarely stops dead centre: turn the outline onto the slice */
        wh.querySelector('.wh-win').setAttribute('transform', 'rotate(' + (((a + i * 45 + 180) % 360 + 360) % 360 - 180) + ')');
        wh.classList.add('won'); done();
      }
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
    fee: '<svg viewBox="0 0 24 24"><path d="M3.5 12.5V4.5h8l9 9-8 8z"/><circle cx="8" cy="9" r="1.5"/><path d="m10.5 16.5 5-5"/></svg>'
  };

  /* ---------- styles ---------- */
  function css() {
    if (document.getElementById('giftCss')) return;
    var s = document.createElement('style'); s.id = 'giftCss';
    s.textContent =
      /* the gift box */
      '.tb{position:relative;display:block;width:100%;aspect-ratio:240/230}' +
      '.tb>svg{position:absolute;inset:0;width:100%;height:100%;overflow:visible}' +
      '.tb-cf>g>g{transform-box:fill-box;transform-origin:center;animation:tbCf 3s ease-in-out infinite}' +
      '@keyframes tbCf{0%,100%{transform:translateY(-4px) rotate(-14deg)}50%{transform:translateY(6px) rotate(22deg)}}' +
      '.tb-fx{position:absolute;inset:0;width:100%;height:100%;z-index:4;pointer-events:none}' +
      /* one solid colour per level */
      '.gift-ov.is-box,.gift-ov.is-wheel{background:#15803d;color:#fff}' +
      '.gift-ov[data-tier=rare]{background:#d42a35}' +
      '.gift-ov[data-tier=epic]{background:#073b20}' +
      '.is-box .gift-head h2,.is-wheel .gift-head h2{margin:0;font-size:38px;font-weight:900;line-height:1.05;letter-spacing:-.6px;color:#fff}' +
      '.is-box .gift-head p,.is-wheel .gift-head p{margin-top:8px;font-size:15px;font-weight:600;color:#fff}' +
      '.is-box .gift-foot,.is-wheel .gift-foot{color:#fff;font-size:12.5px}' +
      /* the prize shows on top of the page the merchant came from */
      '.gift-ov.reveal{background:transparent!important}' +
      '.gift-ov.reveal>:not(.gp):not(.gift-conf){opacity:0;visibility:hidden;transition:opacity .35s,visibility .35s}' +
      '.gift-ov{transition:opacity .25s,background .5s}' +
      '.tb-say{margin-top:26px;padding:0 34px;height:54px;border-radius:27px;background:#fff;font-size:18px;font-weight:900;line-height:54px;color:#16181d;text-align:center;pointer-events:none}' +
      '.tb-say.pulse{animation:gtPulse 1s ease-in-out infinite}' +
      '.gift-ov.is-box .gift-head{padding-top:84px}' +
      '.gift-ov.is-box .gift-stage{margin:auto 0}' +
      /* room for the open lid */
      '.gift-ov.is-box .gift-head,.tb-say{transition:opacity .2s}.is-box.picked .gift-head,.is-box.picked .tb-say{opacity:0}' +
      '.gift-ov.is-box .gift-foot{margin-top:0}' +
      '.gift-ov.is-box .gift-big{font:inherit;display:flex;flex-direction:column;align-items:center;width:280px;animation:none}' +
      '.gift-ov.is-box .gift-big:focus-visible{outline-color:#fff}' +
      /* reward pop-up: the game dims, the card swings up. Plain white card. */
      '.gp{--d:.7s;position:absolute;inset:0;z-index:6;display:flex;flex-direction:column;align-items:center;justify-content:center;background:rgba(0,0,0,.7);animation:gpDim .3s ease-out both}' +
      '@keyframes gpDim{0%{opacity:0}}' +
      '.gp-top{position:relative;text-align:center;color:#fff;animation:gpTop .5s cubic-bezier(.3,1.6,.5,1) calc(var(--d) + .5s) both}' +
      '@keyframes gpTop{0%{opacity:0;transform:translateY(26px) scale(.6)}}' +
      '.gp-am{font-family:"Noto Sans Ethiopic","Kefa","Nyala","Ebrima",sans-serif;font-size:15px;font-weight:700;color:#ffd23f}' +
      '.gp-t{margin-top:2px;font-size:33px;font-weight:900;letter-spacing:-.6px;line-height:1.15}' +
      '.gp-in{position:relative;margin-top:66px;animation:gpCard .75s cubic-bezier(.3,.8,.4,1) var(--d) both}' +
      /* a thin sliver that spins open to the full card */
      '@keyframes gpCard{0%{opacity:0;transform:perspective(900px) scale(.08) rotateY(84deg)}12%{opacity:1}45%{transform:perspective(900px) scale(.62) rotateY(66deg)}78%{transform:perspective(900px) scale(1.06) rotateY(-10deg)}100%{opacity:1;transform:perspective(900px)}}' +
      '.gp-card{position:relative;width:300px;padding:84px 24px 24px;border-radius:28px;text-align:center;background:#fff}' +
      '.gp-card>:not(.gp-art){position:relative}' +
      '.gp-fx{position:absolute;inset:0;width:100%;height:100%;pointer-events:none}' +
      '.gift-ov.is-wheel .gift-wheel{transform-origin:50% 0;transition:transform .9s cubic-bezier(.3,1.2,.5,1)}' +
      '.gift-ov.is-wheel.lit .gift-wheel{transform:scale(1.12)}' +
      '.gp-art{position:absolute;left:50%;top:-56px;width:124px;height:124px;margin-left:-62px;animation:gpArt .5s cubic-bezier(.3,1.7,.5,1) calc(var(--d) + .45s) both,gpBob 2.6s ease-in-out calc(var(--d) + 1s) infinite}@keyframes gpArt{0%{opacity:0;scale:.2}}' +
      '.gp-art svg{position:absolute;inset:0;width:100%;height:100%;overflow:visible}' +
      '@keyframes gpBob{0%,100%{transform:rotate(-4deg)}50%{transform:translateY(-7px) rotate(4deg)}}' +
      '.gp-orb path{fill:none;stroke:#ffd23f;stroke-width:5;stroke-linecap:round}' +
      '.gp-lbl{display:flex;align-items:center;gap:10px;font-size:15px;font-weight:800;color:#16181d}' +
      '.gp-lbl:before,.gp-lbl:after{content:"";flex:1;height:1.5px;background:#e3e6e4}' +
      '.gp-amt{margin-top:8px;font-size:66px;line-height:1;font-weight:900;color:#e2332f;letter-spacing:-2px;font-variant-numeric:tabular-nums}' +
      '.gp-amt small{margin-left:6px;font-size:21px;font-weight:900;letter-spacing:0}' +
      '.gp.green .gp-amt{color:#14803f}' +
      '.gp-sub{margin-top:8px;font-size:13px;line-height:1.45;color:#5f6671}' +
      '.gp-code{display:inline-block;margin-top:12px;padding:7px 16px;border:1.5px dashed #1c9b52;border-radius:10px;font-size:15px;font-weight:800;letter-spacing:1px;color:#1b7341;background:#fff}' +
      '.gp-ref{margin-top:10px;font-size:11.5px;color:#5f6671}.gp-ref b{color:#16181d;letter-spacing:.4px}' +
      '.gp-btn{position:relative;display:block;width:100%;height:54px;margin:20px 0 0;border:none;border-radius:28px;overflow:hidden;background:#15803d;color:#fff;font:inherit;font-size:18px;font-weight:900;cursor:pointer}' +
      '.gp-btn:after{content:"";position:absolute;top:0;bottom:0;left:-40%;width:20%;transform:skewX(-20deg);background:rgba(255,255,255,.3);animation:gpShine 2.6s ease-in-out calc(var(--d) + 1s) infinite}' +
      '@keyframes gpShine{45%,100%{left:120%}}' +
      '.gp-btn:active{transform:scale(.97)}' +
      '.gp-card:focus{outline:none}.gp-btn:focus-visible{outline:3px solid #0b4f28;outline-offset:3px}.gp-close:focus-visible{outline:2px solid #fff}' +
      '.gp-close{position:relative;width:44px;height:44px;margin-top:20px;padding:0;border:none;background:none;cursor:pointer;animation:gpDim .4s ease-out calc(var(--d) + .9s) both}' +
      '.gp-close svg{width:32px;height:32px;display:block;margin:auto;fill:none;stroke:#fff;stroke-width:1.6;stroke-linecap:round;opacity:.85}' +
      /* the festive banner on success pages (campaign) */
      '.gift-ban{position:relative;display:block;width:100%;height:132px;margin:14px 0 0;padding:0;border:none;border-radius:20px;overflow:hidden;cursor:pointer;text-align:left;font:inherit;color:#fff;background:#15803d;box-shadow:0 8px 20px rgba(16,90,44,.25)}' +
      '.gb-wire{position:absolute;left:-4%;right:-4%;top:-8px;height:34px}' +
      '.gb-wire svg{width:100%;height:100%}' +
      '.gb-bulb{animation:gbTw 1.4s ease-in-out infinite}' +
      '@keyframes gbTw{50%{opacity:.35}}' +
      '.gb-txt{position:absolute;left:16px;top:28px;right:44%}' +
      '.gb-am{display:block;font-family:"Noto Sans Ethiopic","Kefa","Nyala","Ebrima",sans-serif;font-size:21px;font-weight:800;line-height:1.1;color:#ffe9a0}' +
      '.gb-big{display:block;margin-top:2px;font-size:23px;font-weight:900;line-height:1;letter-spacing:.5px;color:#fff}' +
      '.gb-pill{display:inline-block;margin-top:10px;padding:5px 11px;border-radius:14px;background:#fff;font-size:11px;font-weight:800;color:#14773c}' +
      '.gb-art{position:absolute;right:10px;bottom:8px;width:128px;height:118px}' +
      '.gb-art>.gb-wh,.gb-art>.tb{position:absolute;left:0;bottom:0;width:120px}' +
      '.gb-wh .wh-disc{animation:gbSpinIdle 12s linear infinite}' +
      '@keyframes gbSpinIdle{to{transform:rotate(360deg)}}' +
      '.gb-hat{position:absolute;width:58px;right:0;top:-2px;transform:rotate(18deg);filter:drop-shadow(0 4px 4px rgba(80,0,0,.35))}' +
      '.gb-glint{position:absolute;inset:0;background:linear-gradient(110deg,transparent 30%,rgba(255,255,255,.22) 45%,transparent 60%);transform:translateX(-100%);animation:gbGlint 3.6s ease-in-out infinite}' +
      '@keyframes gbGlint{60%,100%{transform:translateX(100%)}}' +
      /* the wheel */
      '.wh{position:relative;display:block;width:100%;aspect-ratio:1}' +
      '.wh>svg{position:absolute;left:0;top:0;width:100%;height:100%;user-select:none}' +
      '.wh-disc{will-change:transform}' +
      '.wh:not(.spinning) .wh-btn{animation:whBtn 1.5s ease-in-out infinite}' +
      '@keyframes whBtn{50%{transform:scale(1.07)}}' +
      '.wh-disc.back{transition:transform .5s cubic-bezier(.3,1.5,.5,1)}' +
      '.wh-win{opacity:0}' +
      '.wh.won .wh-win{opacity:1;animation:whWin .5s ease-in-out 3}' +
      '@keyframes whWin{50%{opacity:.2}}' +
      '.wh>.wh-ptr{left:45.6%;top:-3.4%;width:8.8%;height:auto;aspect-ratio:60/76;transform-origin:50% 32%;z-index:2}' +
      '.wh-ptr.kick{animation:whKick .22s ease-out}' +
      '@keyframes whKick{30%{transform:rotate(var(--kick,18deg))}100%{transform:rotate(0)}}' +
      /* larger than the phone, half below the bottom edge */
      '.gift-ov.is-wheel{touch-action:none;user-select:none;-webkit-user-select:none}' +
      '.gift-ov.is-wheel .gift-head{padding-top:84px}' +
      '.gift-ov.is-wheel .gift-foot{margin:14px 0 0;padding:0 24px}' +
      '.gift-ov.is-wheel .gift-stage{position:absolute;left:0;right:0;top:52%;margin:0;height:0}' +
      '.gift-ov.is-wheel .gift-wheel{position:absolute;left:50%;top:0;width:min(540px,138vw);max-width:none;margin-left:max(-270px,-69vw);padding:0;border:none;background:none}' +
      '.gift-ov.is-wheel.reveal .gift-stage{transform:none}' +
      '.wh-swipe{position:absolute;left:0;right:0;bottom:38px;text-align:center;font-size:20px;font-weight:900;pointer-events:none;transition:opacity .2s}' +
      '.wh-swipe svg{display:block;width:34px;height:44px;margin:0 auto 4px;fill:none;stroke:#fff;stroke-width:4;stroke-linecap:round;stroke-linejoin:round}' +
      '.wh-swipe path{animation:whUp 1.3s ease-in-out infinite}.wh-swipe path:nth-child(1){animation-delay:.3s}.wh-swipe path:nth-child(2){animation-delay:.15s}' +
      '@keyframes whUp{0%,100%{opacity:.25;transform:translateY(5px)}45%{opacity:1;transform:translateY(-3px)}}' +
      '.gift-ov.picked .wh-swipe{opacity:0}' +
      '.gift-big.gift-wheel{animation:none}' +
      '.gift-wheel:focus-visible{outline:4px solid #fff;outline-offset:4px;border-radius:50%}' +
      /* the goal: a bar with a box or wheel at each step */
      '.gl-t{display:block;font-size:16px;letter-spacing:-.1px;font-weight:800;line-height:1.3;color:#16181d}' +
      '.gl-s{display:block;margin-top:2px;font-size:12.5px;line-height:1.35;color:#5f6671}' +
      '.gl-bar{position:relative;display:block;height:10px;margin:28px 20px 26px 0;border-radius:5px;background:#e4e9e6}' +
      '.gl-bar>i{position:absolute;left:0;top:0;bottom:0;border-radius:5px;background:#1c9b52;transition:width .9s cubic-bezier(.3,.9,.4,1)}' +
      '.gl-m{position:absolute;top:-20px;width:60px;margin-left:-30px;text-align:center}' +
      '.gl-m svg{display:block;width:34px;height:34px;margin:0 auto}' +
      '.gl-m em{display:block;margin-top:4px;font-style:normal;font-size:12px;font-weight:500;line-height:15px;white-space:nowrap;color:#5f6671}.gl-m em b{font-weight:800;color:#16181d}' +
      '.gl-m.off svg{stroke:none;--b:#b9c3bd!important;--bs:#a5b1aa!important;--r:#eef2f0!important}' +
      '.gl-m.hit svg{animation:glHit .6s cubic-bezier(.3,1.6,.5,1) .7s both}@keyframes glHit{0%{transform:scale(1)}40%{transform:scale(1.5)}100%{transform:none}}' +
      /* on a success page */
      '.gl-card{display:block;width:100%;margin:14px 0 6px;padding:13px 14px 12px;border-radius:14px;background:#f3f6f4;text-align:left;font:inherit;color:#16181d}' +
      '.gl-won{display:flex;align-items:center;gap:12px;width:100%;margin-top:32px;padding:12px 0 0;border:0;border-top:1px solid #dde3df;background:none;text-align:left;font:inherit;color:inherit}' +
      '.gl-won svg{flex:0 0 40px;width:40px;height:40px;overflow:visible}.gl-won b{display:block;font-size:14px;font-weight:800}.gl-won small{display:block;margin-top:1px;font-size:12px;color:#5f6671}' +
      '.gl-go{margin-left:auto;flex-shrink:0;height:36px;padding:0 18px;border:0;border-radius:18px;background:#15803d;color:#fff;font:inherit;font-size:13.5px;font-weight:800;line-height:36px;cursor:pointer}' +
      '.gl-go{transition:transform .12s}.gl-go:active{transform:scale(.95)}.gl-go:focus-visible{outline:2px solid #15803d;outline-offset:2px}' +
      /* a payment arrives while the app is open */
      '.gl-note{position:fixed;left:12px;right:12px;top:14px;z-index:390;display:flex;align-items:center;gap:12px;padding:13px 14px;border-radius:16px;background:#16181d;color:#fff;transform:translateY(-140%);transition:transform .4s cubic-bezier(.3,1.2,.5,1)}' +
      '.gl-note.on{transform:none}.gl-note svg{flex:0 0 34px;width:34px;height:34px}.gl-note b{display:block;font-size:14px;font-weight:800}.gl-note small{display:block;margin-top:1px;font-size:12.5px;line-height:1.35;color:#d9dcdf}' +
      /* game overlay: one big basket in the middle */
      '.gift-ov{position:fixed;inset:0;z-index:400;display:flex;flex-direction:column;background:#fff;opacity:0;transition:opacity .25s;overflow:hidden;font-family:Switzer,Inter,sans-serif}' +
      '.gift-ov.on{opacity:1}' +
      '.gift-x{position:absolute;left:14px;top:22px;z-index:5;width:36px;height:36px;border:none;border-radius:50%;background:rgba(255,255,255,.7);cursor:pointer;display:flex;align-items:center;justify-content:center}' +
      '.gift-x svg{width:18px;height:18px;fill:none;stroke:#16181d;stroke-width:2.2;stroke-linecap:round}' +
      '.gift-head{position:relative;z-index:2;padding:54px 26px 0;text-align:center}' +
      '.gift-kick{display:inline-block;padding:5px 12px;border-radius:12px;background:#c8211c;color:#fff;font-size:10px;font-weight:800;letter-spacing:1px}' +
      '.gift-head h2{margin-top:12px;font-size:25px;font-weight:800;color:#16181d;letter-spacing:-.2px}' +
      '.gift-head p{margin-top:6px;font-size:13.5px;line-height:1.45;color:#6b7280}' +
      '.gift-stage{position:relative;display:flex;flex-direction:column;align-items:center;margin-top:64px;transition:transform .7s cubic-bezier(.3,1.2,.5,1)}' +
      '.gift-big{position:relative;z-index:2;width:330px;max-width:100%;padding:0;border:none;background:none;cursor:pointer;-webkit-tap-highlight-color:transparent;animation:gbIdle 3.2s ease-in-out infinite}' +
      '.gift-big:focus-visible{outline:3px solid #1c9b52;outline-offset:6px;border-radius:24px}' +
      '@keyframes gbIdle{0%,62%,100%{transform:translateY(0) rotate(0)}70%{transform:translateY(-8px) rotate(-2.5deg)}78%{transform:translateY(-8px) rotate(2.5deg)}86%{transform:translateY(0) rotate(0)}}' +
      '@keyframes gtPulse{50%{transform:scale(1.05)}}' +
      '.gift-ov.picked .gift-big{animation:none;cursor:default}' +
      '.gift-ov.reveal .gift-stage{transform:translateY(-14px) scale(.9)}' +
      '.gift-ov.auto.is-box .gift-stage{animation:gfPop .65s cubic-bezier(.3,1.5,.5,1) both}.gift-ov.auto.is-wheel .gift-stage{animation:gfUp .6s cubic-bezier(.2,.9,.3,1) both}' +
      '@keyframes gfPop{from{scale:.3;opacity:0}}@keyframes gfUp{from{translate:0 260px}}@media (prefers-reduced-motion:reduce){.gift-ov.auto .gift-stage{animation:none!important}}' +
      /* the reward card */
      '.gift-foot{margin-top:auto;padding:0 24px 30px;text-align:center;font-size:11.5px;color:#6b7280;line-height:1.5}' +
      /* confetti */
      '.gift-conf{position:absolute;top:-12px;width:8px;height:12px;border-radius:2px;z-index:7;pointer-events:none;animation:gfFall linear forwards}' +
      '@keyframes gfFall{to{transform:translate(var(--dx),900px) rotate(var(--r));opacity:.9}}' +
      '@media (prefers-reduced-motion:reduce){.tb-cf>g>g,.gp *,.gp,.gb-bulb,.gb-glint,.gb-wh .wh-disc,.wh-btn,.wh-swipe path,.gift-big,.gl-m svg{animation:none!important}}';
    document.head.appendChild(s);
  }

  /* ---------- the daily goal ---------- */
  function gameNow() { var g = Q.get('game') || Q.get('play'); return g === 'basket' || g === 'wheel' ? g : CFG.game; }
  function playName(tier) { return TIERS[tier].label + (gameNow() === 'wheel' ? ' spin' : ' box'); }
  function mini(tier) {
    return '<svg viewBox="0 0 40 40" aria-hidden="true"' + (tier === 'epic' ? ' stroke="#8fa39a" stroke-width="1.500"' : '') + ' style="' + TIERS[tier].v + '">' + (gameNow() === 'wheel'
      ? '<circle cx="20" cy="21" r="17" style="fill:var(--b)"/><circle cx="20" cy="21" r="12.500" style="fill:var(--r)"/><path d="M20 21L20 8.500A12.500 12.500 0 0 1 30.800 14.700ZM20 21L30.800 27.300A12.500 12.500 0 0 1 20 33.500ZM20 21L9.200 27.300A12.500 12.500 0 0 1 9.200 14.700Z" style="fill:var(--b)"/><circle cx="20" cy="21" r="4" fill="#16181d"/><path d="M20 9L15.500 2H24.500Z" fill="#16181d"/>'
      : '<rect x="6" y="18" width="28" height="19" rx="3" style="fill:var(--b)"/><rect x="6" y="19" width="28" height="4" style="fill:var(--bs)"/><rect x="3" y="11" width="34" height="9" rx="2.500" style="fill:var(--b)"/><path d="M17 11H23V37H17Z" style="fill:var(--r)"/><path d="M20 11C14 1 5 3 8 8c2 3 8 3 12 3 4 0 10 0 12-3 3-5-6-7-12 3Z" stroke-width="1" style="fill:var(--r);stroke:var(--bs)"/>') + '</svg>';
  }
  /* the three goals sit evenly on the bar, whatever their numbers */
  function fill(n) {
    for (var i = 0, a = 0; i < 3; i++) { if (n < GOALS[i]) return (i + (n - a) / (GOALS[i] - a)) * 100 / 3; a = GOALS[i]; }
    return 100;
  }
  function bar(before, after) {
    return '<span class="gl-bar" role="img" aria-label="' + after + ' of ' + GOALS[2] + ' sales"><i style="width:' + fill(before).toFixed(1) + '%" data-to="' + fill(after).toFixed(1) + '"></i>' + GOALS.map(function (g, i) {
      return '<span class="gl-m' + (after < g ? ' off' : before < g ? ' hit' : '') + '" style="left:' + ((i + 1) * 100 / 3).toFixed(2) + '%">' + mini(LEVEL[i]) + '<em><b>' + g + '</b> ' + TIERS[LEVEL[i]].label + '</em></span>';
    }).join('') + '</span>';
  }
  function grow(root) { root.querySelectorAll('.gl-bar>i').forEach(function (e) { void e.offsetWidth; setTimeout(function () { e.style.width = e.dataset.to + '%'; }, 60); }); }
  function sales(n) { return n + (n === 1 ? ' sale' : ' sales'); }
  function nextText(n) {
    for (var i = 0; i < 3; i++) if (n < GOALS[i]) return (GOALS[i] - n) + ' more ' + (GOALS[i] - n === 1 ? 'sale' : 'sales') + ' to your ' + playName(LEVEL[i]);
    return 'All 3 goals reached today';
  }
  /* before: where the bar starts from, to show it growing */
  function goal(before) {
    css();
    var n = load().steps;
    return { steps: n, title: nextText(n), sub: n >= GOALS[2] ? 'New goals start tomorrow.' : n ? sales(n) + ' today' : 'Every sale counts. Start with your first one.', bar: bar(before === undefined ? n : before, n) };
  }

  /* ---------- success page ----------
     A sale moves the bar. Nothing pops up unless the sale reached a goal. */
  function card(o) {
    css();
    var x = addSale(o.ref, o.from);
    return x ? '<div class="gl-card" data-gift-ref="' + o.ref + '">' + cardIn(x) + '</div>' : '';
  }
  function cardIn(x) {
    var s = load(), box = x.box && s.boxes.filter(function (b) { return b.ref === x.box; })[0], h = box && s.history.filter(function (q) { return q.ref === x.box; })[0];
    return '<span class="gl-t">' + (box ? 'Goal reached: ' + sales(x.after) : nextText(x.after)) + '</span><span class="gl-s">' + (box ? 'You earned a ' + playName(box.tier) + '.' : x.after > GOALS[2] ? 'New goals start tomorrow.' : sales(x.after) + ' today') + '</span>' + bar(x.before, x.after) +
      (h ? '<div class="gl-won">' + prizeArt(prize(h.id).kind) + '<span><b>You won ' + (prize(h.id).win || h.title) + '</b><small>' + prize(h.id).done + '</small></span></div>'
        : box && s.shown[x.box] ? '<div class="gl-won">' + mini(box.tier) + '<span><b>' + playName(box.tier) + ' saved</b><small>Use it any time in Rewards.</small></span><button type="button" class="gl-go" data-gift-play>' + (gameNow() === 'wheel' ? 'Spin' : 'Open') + '</button></div>' : '');
  }
  /* The success page shows first, then the game opens on top of it. It waits
     while a receipt QR or sheet is open and never shows after the merchant left. */
  var WAIT = 2000;
  function bind(root) {
    (root || document).querySelectorAll('[data-gift-ref]').forEach(function (el) {
      var x = load().seen[el.dataset.giftRef];
      /* right under the result, where it is seen without scrolling */
      var top = (el.closest('.page') || document).querySelector('.result-title');
      if (top) top.insertAdjacentElement('afterend', el);
      grow(el);
      function again() { if (!el.isConnected) return; el.innerHTML = cardIn({ before: x.after, after: x.after, box: x.box }); var b = el.querySelector('[data-gift-play]'); if (b) b.onclick = function () { play(x.box, again); }; }
      if (!x.box) return;
      if (load().shown[x.box]) { again(); return; }
      setTimeout(function show() {
        if (!el.isConnected || !el.getClientRects().length) return;
        if (document.hidden || document.body.classList.contains('sheet-open') || document.querySelector('.tx-qr.on,.gift-ov')) { setTimeout(show, 700); return; }
        var s = load(); s.shown[x.box] = 1; save(s);
        open({ ref: x.box, auto: true, onClose: again });
      }, WAIT);
    });
  }
  function play(ref, onClose) { open({ ref: ref, onClose: onClose }); }
  /* a message at the top of the screen, as when a customer pays */
  function notify(title, text) {
    css();
    var n = document.createElement('div'); n.className = 'gl-note'; n.setAttribute('role', 'status');
    n.innerHTML = mini(waiting().length ? waiting()[waiting().length - 1].tier : 'common') + '<span><b>' + title + '</b><small>' + text + '</small></span>';
    document.body.appendChild(n); void n.offsetWidth; n.classList.add('on');
    setTimeout(function () { n.classList.remove('on'); setTimeout(function () { n.remove(); }, 500); }, 4200);
  }

  /* ---------- the game ---------- */
  function open(o) {
    css();
    var s = load(), game = o.game || gameNow(), isWheel = game === 'wheel';
    var box = s.boxes.filter(function (b) { return b.ref === o.ref; })[0] || { tier: o.tier || 'common', from: 'Preview' };
    if (s.played[o.ref]) return;
    var sub = /^Daily goal/.test(box.from) ? box.from.replace('Daily goal, ', '') + ' today. Well done!' : box.from === 'Free every day' ? 'Your free one for today.' : 'Every ' + (isWheel ? 'spin' : 'box') + ' wins.';
    var ov = document.createElement('div');
    ov.className = 'gift-ov' + (o.auto ? ' auto' : '') + (isWheel ? ' is-wheel' : ' is-box');
    ov.setAttribute('data-tier', box.tier);
    ov.setAttribute('role', 'dialog'); ov.setAttribute('aria-modal', 'true'); ov.setAttribute('aria-label', isWheel ? 'Spin the wheel' : 'Open your gift box');
    ov.innerHTML = '<button type="button" class="gift-x" aria-label="Close"><svg viewBox="0 0 24 24"><path d="M6 6l12 12M18 6 6 18"/></svg></button>' +
      '<div class="gift-head"><h2>' + TIERS[box.tier].label + (isWheel ? ' spin' : ' box') + '</h2><p>' + sub + '</p></div>' +
      (isWheel ? '<div class="gift-foot">Slice sizes do not show the chances.</div>' +
          '<div class="gift-stage"><div class="wh-swipe"><svg viewBox="0 0 34 44" aria-hidden="true"><path d="M7 15 17 5l10 10"/><path d="M7 27 17 17l10 10"/><path d="M7 39 17 29l10 10"/></svg>Swipe up to spin</div>' +
          '<button type="button" class="gift-wheel gift-big" aria-label="Spin the wheel">' + wheel(box.tier) + '</button></div>'
        : '<div class="gift-stage"><button type="button" class="gift-big" aria-label="Open the box">' + box2d(box.tier) + '<span class="tb-say pulse">Tap to open</span></button></div>' +
          '<div class="gift-foot">Prizes are chosen at random.</div>');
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
    var big = ov.querySelector('.gift-big'), rig = isWheel ? null : boxRig(big.querySelector('.tb')), picked = false, fling = {}, dragged = false;
    if (isWheel) swipe();
    big.onclick = function () {
      if (dragged || picked) return;
      picked = true;
      /* the prize is settled and paid now; the box or wheel only reveals it */
      var pz = draw(box.tier), st = load(), entry = { ref: o.ref, id: pz.id, at: Date.now(), tier: box.tier, from: box.from, game: game, rwd: rewardRef(), title: pz.title };
      if (pz.kind === 'ticket') entry.code = ticketCode();
      if (box.from !== 'Preview') { st.played[o.ref] = 1; st.history.unshift(entry); save(st); }
      ov.classList.add('picked');
      if (isWheel) {
        ov.querySelector('.gift-head p').textContent = 'Good luck!';
        var at = slices(box.tier).map(function (p, i) { return p === pz ? i : -1; }).filter(function (i) { return i > -1; });
        spin(big.querySelector('.wh'), at[Math.floor(Math.random() * at.length)], fling, function () {
          ov.classList.add('lit');
          setTimeout(function () { reveal(pz, entry); }, 900);
        });
        return;
      }
      var tb = big.querySelector('.tb');
      tb.querySelector('.tb-prize').innerHTML = prizeArt(pz.kind).replace('<svg ', '<svg width="108" height="108" ');
      rig.open(); if (navigator.vibrate) navigator.vibrate(18);
      setTimeout(function () { fountain(ov, tb, pz.kind === 'cash'); if (navigator.vibrate) navigator.vibrate([30, 30, 60]); }, POP * 1000);
      setTimeout(function () { reveal(pz, entry); }, 1700);
    };
    /* Swipe up (or sideways) anywhere: the wheel follows the finger, then a
       quick enough swipe spins it. A small one springs back. */
    function swipe() {
      var disc = big.querySelector('.wh-disc'), p = null;
      ov.addEventListener('pointerdown', function (e) {
        if (picked || e.target.closest('.gift-x')) return;
        dragged = false; disc.classList.remove('back');
        p = { x: e.clientX, y: e.clientY, axis: '', rot: 0, v: 0, t: e.timeStamp };
      });
      ov.addEventListener('pointermove', function (e) {
        if (!p || picked) return;
        var dx = e.clientX - p.x, dy = p.y - e.clientY;
        if (!p.axis) { if (Math.max(Math.abs(dx), Math.abs(dy)) < 8) return; p.axis = Math.abs(dy) > Math.abs(dx) ? 'y' : 'x'; dragged = true; }
        var rot = (p.axis === 'y' ? dy : dx) * .28, dt = Math.max(1, e.timeStamp - p.t);
        p.v = p.v * .5 + (rot - p.rot) / dt * 1000 * .5; p.rot = rot; p.t = e.timeStamp;
        disc.style.transform = 'rotate(' + rot + 'deg)';
      });
      function end(e) {
        if (!p || picked) return;
        var q = p; p = null;
        if (!q.axis) return;
        if (e.type === 'pointerup' && (Math.abs(q.rot) > 14 || (Math.abs(q.rot) > 6 && Math.abs(q.v) > 120))) {
          fling = { a: q.rot, dir: q.rot < 0 ? -1 : 1, v: Math.abs(q.v) * 5 };
          dragged = false; big.onclick();
        } else { disc.classList.add('back'); disc.style.transform = 'rotate(0deg)'; }
        /* the click that follows a swipe is not a tap */
        setTimeout(function () { dragged = false; }, 60);
      }
      ov.addEventListener('pointerup', end);
      ov.addEventListener('pointercancel', end);
    }
    /* the reward pop-up: a star bursts and the reward card spins out of it */
    function reveal(pz, entry) {
      var gp = document.createElement('div'), num = /^\d+$/.test(pz.amt) && +pz.amt > 1;
      /* the ring passes behind the prize, then in front of it */
      function ring(d) { return '<svg class="gp-orb" viewBox="0 0 124 124" aria-hidden="true"><g transform="rotate(-10 62 82)"><path d="' + d + '"/></g></svg>'; }
      /* red prizes get the green card so they stand out */
      gp.className = 'gp' + (pz.kind === 'fee' ? ' green' : '');
      gp.innerHTML = '<canvas class="gp-fx" aria-hidden="true"></canvas>' +
        '<div class="gp-top"><div class="gp-am" lang="am">\u12a5\u1295\u12b3\u1295 \u12f0\u1235 \u12a0\u1208\u12ce\u1275!</div><div class="gp-t">Congratulations!</div></div>' +
        '<div class="gp-in"><div class="gp-card" tabindex="-1" role="alertdialog" aria-label="You won ' + pz.title + '">' +
          '<div class="gp-art">' + ring('M-14 82A76 20 0 0 1 138 82') + prizeArt(pz.kind) + ring('M-14 82A76 20 0 0 0 138 82') + '</div>' +
          '<div class="gp-lbl">' + pz.label + '</div>' +
          '<div class="gp-amt"><span class="gp-n">' + pz.amt + '</span>' + (pz.unit ? '<small>' + pz.unit + '</small>' : '') + '</div>' +
          '<div class="gp-sub">' + pz.done + '</div>' +
          (entry.code ? '<div class="gp-code">' + entry.code + '</div>' : '') +
          '<div class="gp-ref">Reward ref. <b>' + entry.rwd + '</b></div>' +
          '<button type="button" class="gp-btn">Done</button>' +
        '</div></div>' +
        '<button type="button" class="gp-close" aria-label="Close"><svg viewBox="0 0 32 32"><circle cx="16" cy="16" r="14.5"/><path d="M11 11l10 10M21 11 11 21"/></svg></button>';
      ov.appendChild(gp);
      ov.classList.add('reveal');
      setTimeout(confetti, 1200); burst(gp.querySelector('.gp-fx'), pz.kind === 'cash');
      /* the amount counts up as the card lands */
      if (num && !(window.matchMedia && matchMedia('(prefers-reduced-motion: reduce)').matches)) {
        var el = gp.querySelector('.gp-n'), end = +pz.amt, t0 = performance.now() + 1200;
        el.textContent = '0';
        (function up(now) {
          var t = Math.max(0, Math.min(1, (now - t0) / 800));
          el.textContent = Math.round(end * (1 - Math.pow(1 - t, 3)));
          if (t < 1) requestAnimationFrame(up);
        })(performance.now());
      }
      gp.querySelector('.gp-btn').onclick = gp.querySelector('.gp-close').onclick = close;
      gp.querySelector('.gp-card').focus({ preventScroll: true });
    }
    /* the win moment, drawn like a short clip: a big gold star pops up, swells
       and bursts into small stars; the card then spins out of the same spot.
       Cash prizes throw a few coins as the card lands. Everything is placed by
       time, not by frame, so a slow phone shows the same flight. */
    function burst(cv, cash) {
      if (window.matchMedia && matchMedia('(prefers-reduced-motion: reduce)').matches) return;
      var W = cv.clientWidth, H = cv.clientHeight, dpr = Math.min(2, window.devicePixelRatio || 1), g = cv.getContext('2d');
      cv.width = W * dpr; cv.height = H * dpr;
      var cx = W / 2, cy = H * .5, POP = .55, ps = [], lines = [], t0 = 0, i, a;
      var COL = ['#ffc928', '#ffe27a', '#ffc928', '#ffffff', '#ffd95a', '#5fd693', '#ff6a5e'];
      for (i = 0; i < 32; i++) {
        a = i / 32 * 6.283 + Math.random() * .2;
        var v = (.3 + .7 * Math.sqrt(Math.random())) * 760;
        ps.push({ d: POP, vx: Math.cos(a) * v, vy: Math.sin(a) * v, k: 2.7, fall: 130, r: 4 + Math.random() * 8, rot: Math.random() * 6, vr: Math.random() * 10 - 5, life: .8 + Math.random() * .7, c: COL[i % COL.length] });
      }
      for (i = 0; i < 14; i++) lines.push({ a: i / 14 * 6.283 + Math.random() * .16, l: 110 + Math.random() * 130 });
      if (cash) for (i = 0; i < 7; i++) {
        a = -1.57 + (Math.random() - .5) * 2.4;
        ps.push({ d: 1.25 + Math.random() * .12, vx: Math.cos(a) * 420, vy: Math.sin(a) * (560 + Math.random() * 380), k: .7, fall: 560, r: 9 + Math.random() * 8, coin: true, rot: Math.random() * 6, vr: 5 + Math.random() * 8, life: 3 });
      }
      function bigStar() {
        g.lineJoin = 'round'; g.lineWidth = 34; g.strokeStyle = g.fillStyle = '#ffc928';
        starPath(g, 66, .56); g.stroke(); g.fill();
        g.strokeStyle = 'rgba(255,255,255,.85)'; g.lineWidth = 8; g.lineCap = 'round';
        g.beginPath(); g.moveTo(-46, -16); g.lineTo(-24, -22); g.lineTo(-13, -44); g.stroke();
      }
      function frame(now) {
        if (!cv.isConnected) return;
        if (!t0) t0 = now;
        var t = (now - t0) / 1000, q, live = t < 1.6;
        g.setTransform(dpr, 0, 0, dpr, 0, 0); g.clearRect(0, 0, W, H);
        if (t < POP) {
          /* pop in past full size, settle, then swell just before it bursts */
          q = Math.min(1, t / .34) - 1;
          var z = 1 + 2.7 * q * q * q + 1.7 * q * q, sw = Math.max(0, (t - .42) / (POP - .42));
          g.save(); g.translate(cx, cy); g.rotate((1 - Math.min(1, t / .34)) * -.9 + Math.sin(t * 46) * .05 * (t > .34 ? 1 : 0)); g.scale(z * (1 + .28 * sw * sw), z * (1 + .28 * sw * sw));
          bigStar(); g.restore();
        }
        q = (t - POP) / .38;
        if (q > 0 && q < 1) lines.forEach(function (l, n) {
          var e = 1 - Math.pow(1 - q, 3), o = 24 + e * l.l, b = 24 + Math.max(0, q * 1.5 - .5) * l.l;
          g.globalAlpha = 1 - q; g.strokeStyle = n % 3 ? '#ffd95a' : '#fff'; g.lineWidth = 2; g.lineCap = 'round';
          g.beginPath(); g.moveTo(cx + Math.cos(l.a) * b, cy + Math.sin(l.a) * b); g.lineTo(cx + Math.cos(l.a) * o, cy + Math.sin(l.a) * o); g.stroke();
        });
        ps.forEach(function (p) {
          var u = t - p.d; if (u < 0) { live = true; return; }
          var y = cy + p.vy * (1 - Math.exp(-p.k * u)) / p.k + p.fall * u * u;
          if (u > p.life || y > H + 40) return;
          live = true;
          g.globalAlpha = p.coin ? 1 : Math.min(1, (p.life - u) / .45);
          g.save(); g.translate(cx + p.vx * (1 - Math.exp(-p.k * u)) / p.k, y);
          if (p.coin) { g.rotate(p.rot + u); drawCoin(g, p.r, p.rot + p.vr * u); }
          else { g.rotate(p.rot + p.vr * u); drawStar(g, p.r, p.c); }
          g.restore();
        });
        g.globalAlpha = 1;
        if (live && t < 5) requestAnimationFrame(frame); else g.clearRect(0, 0, W, H);
      }
      requestAnimationFrame(frame);
    }
    function confetti() {
      if (window.matchMedia && matchMedia('(prefers-reduced-motion: reduce)').matches) return;
      var cols = ['#d0241e', '#1c9b52', '#f3b63f', '#2ec56d', '#e8343e', '#fff1c9'];
      for (var i = 0; i < 20; i++) {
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
     (from the Rewards links in the flow panel) without touching the day. */
  var playNow = Q.get('play');
  /* ?play=banners: preview both festive banners (as they appear on a success page). */
  if (playNow === 'banners') {
    var show = function () {
      css();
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
        b.onclick = function () { open({ ref: b.dataset.giftRef, game: b.querySelector('.gb-wh') ? 'wheel' : 'basket' }); };
      });
    };
    if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', show); else setTimeout(show, 0);
  }
  if (playNow === 'basket' || playNow === 'wheel') {
    var go = function () { open({ ref: 'DEMO' + Date.now(), game: playNow, tier: LEVEL.indexOf(Q.get('tier')) > -1 ? Q.get('tier') : 'common' }); };
    if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', go); else setTimeout(go, 0);
  }
  return {
    card: card, bind: bind, play: play, goal: goal, grow: grow, addSale: addSale, notify: notify,
    PRIZES: PRIZES, SOURCES: SOURCES, LEVEL: LEVEL, GOALS: GOALS, SIZE: SIZE, CFG: CFG, config: config, defaults: defaults, saveConfig: saveConfig,
    prize: prize, art: prizeArt, icon: function (kind) { return ICO[kind]; }, mini: function (t) { css(); return mini(t); }, playName: playName, game: gameNow,
    box: function (tier) { css(); return box2d(tier); }, wheel: function (tier) { css(); return wheel(tier); }, rig: boxRig,
    history: function () { return load().history; }, status: status, samples: samples,
    waiting: waiting, freeReady: freeReady, claimFree: claimFree
  };
})();
