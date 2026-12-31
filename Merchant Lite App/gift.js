/* ==========================================================================
   Merchant rewards: a daily goal with three steps.
   Each sale moves the merchant towards the next goal; a goal earns a play, and
   a later goal earns a better one (Gift, Lucky, Mega). The play is Find
   the cards, a gift box, a spin of the wheel or a hit in the Genna game, whichever
   the portal's Reward Games page is set to.
   Selling on 5 days of a week, Monday to Sunday, earns one more Mega play.
   Prizes are paid at once: there is nothing to claim. The box, wheel and ball
   pick a prize by chance. Find the cards does not: it is a memory game with one
   known prize for each level, and it is won by finding all the prize cards.

   In the other three the prize is drawn BEFORE the animation (in production: on
   the server); the game only reveals it.

   Use:  GIFT.sold(ref, from, page) -> counts a sale and shows its pop-up over that
                                     success page: the game, or the way to the next goal
         GIFT.welcome(page)       -> after signing in: opens the play that is ready, if any
         GIFT.goal()              -> the goal card's words and bar (home, Rewards)
         GIFT.week()              -> the weekly goal's words and its seven days
         GIFT.addSale(ref, from)  -> counts one sale, once per reference
         GIFT.play(ref)           -> opens an earned box or spin
   Demo: ?gift=<prize id> forces a prize, ?gift=reset clears everything,
         ?gift=day|goal|saved|lucky|mega|full|week starts that flow (see SCENE),
         ?use=cards|basket|wheel|genna switches the game, ?play=<game>&tier=common|
         rare|epic opens a game straight away. With ?gift=<prize id> the prize cards are
         always in the same places, 2, 4 and 9 of the nine (see layout).
   ========================================================================== */
var GIFT = (function () {
  var KEY = 'gift_state_v2', CKEY = 'gift_config_v2', Q = new URLSearchParams(location.search);
  /* localStorage, so the portal (another tab) sees the same rewards. The Flow
     Export page has its own copy, so exporting never touches the real one. */
  var DB = Q.get('export') ? sessionStorage : localStorage;

  /* chance: percent for the Gift, Lucky and Mega level; each column adds up to
     100. These are the defaults: the portal's Reward Games page changes them.
     In production this lives on the server, with stock and budget limits. */
  var PRIZES = [
    { id: 'air10', amt: '10', unit: 'ETB', label: 'Airtime', kind: 'airtime', chance: [25, 25, 10], title: '10 ETB airtime', done: 'Added to your M-PESA line.' },
    { id: 'air25', amt: '25', unit: 'ETB', label: 'Airtime', kind: 'airtime', chance: [0, 8, 20], title: '25 ETB airtime', done: 'Added to your M-PESA line.' },
    { id: 'data', amt: '100', unit: 'MB', label: 'Data bundle', kind: 'data', chance: [15, 18, 20], title: '100 MB data bundle', win: 'a 100 MB data bundle', done: 'Active on your line for 7 days.' },
    { id: 'cash20', amt: '20', unit: 'ETB', label: 'Cashback', kind: 'cash', chance: [3, 7, 15], title: '20 ETB cashback', done: 'Paid into your working account.' },
    { id: 'cash100', amt: '100', unit: 'ETB', label: 'Cashback', kind: 'cash', chance: [0, 1, 4], title: '100 ETB cashback', done: 'Paid into your working account.' },
    { id: 'ticket', amt: '1', unit: 'TICKET', label: 'Monday 100,000 ETB draw', kind: 'ticket', chance: [20, 16, 15], title: 'Monday draw ticket', win: 'a Monday draw ticket', done: 'You are in Monday\u2019s draw.' },
    { id: 'points', amt: '50', unit: 'PTS', label: 'Loyalty points', kind: 'points', chance: [35, 20, 6], title: '50 loyalty points', done: 'Added to your loyalty balance.' },
    { id: 'fee', amt: 'FREE', unit: '', label: 'Next transaction fee', kind: 'fee', chance: [2, 5, 10], title: 'Free next transaction', win: 'a free next transaction', done: 'Your next transaction is free.' }
  ];

  /* ---------- settings from the portal's Reward Games page ----------
     Kept in this browser (localStorage) for the prototype.
     steps: how far one transaction moves the goal; 0 does not count.
     Only payments received from customers count, unless the portal adds more. */
  var SOURCES = [
    { id: 'payment', label: 'Customer payment', steps: 1, from: ['Customer payment'] },
    { id: 'airtime', label: 'Airtime sale', steps: 0, from: ['Airtime sold'] },
    { id: 'package', label: 'Package sale', steps: 0, from: ['Package sold'] },
    { id: 'deposit', label: 'Pay to mobile number', steps: 0, from: ['Deposit successful'] },
    { id: 'withdraw', label: 'Withdrawal', steps: 0, from: ['Withdrawal successful'] },
    { id: 'bank', label: 'Send to bank', steps: 0, from: ['Sent to bank'] },
    { id: 'dstv', label: 'DStv payment', steps: 0, from: ['Payment successful'] },
    { id: 'credit', label: 'Credit payment and repayment', steps: 0, from: ['Credit payment', 'Loan repayment'] }
  ];
  var SIZE = 'small';   /* the sample shop; in production set from each shop's usual sales */
  var DEFAULTS = PRIZES.map(function (p) { return Object.assign({}, p); });
  function defaults() {
    var c = { v: 3, game: 'cards', free: true, cards: { look: 3, levels: [{ grid: 3, find: 3, prize: 'air10' }, { grid: 4, find: 3, prize: 'air25' }, { grid: 4, find: 4, prize: 'cash100' }] }, goals: { small: [3, 6, 9], medium: [10, 20, 30], large: [20, 40, 60] }, earn: {}, prizes: {} };
    DEFAULTS.forEach(function (p) { c.prizes[p.id] = { on: true, amt: p.amt, chance: p.chance.slice() }; });
    SOURCES.forEach(function (x) { c.earn[x.id] = x.steps; });
    return c;
  }
  function config() {
    try {
      var old = JSON.parse(DB.getItem(CKEY) || 'null'), c = Object.assign(defaults(), old);
      if (!c.cards || !c.cards.levels) c.cards = defaults().cards;
      /* settings saved before the card game (3) or payments-only (2) became the default */
      if (old && old.v !== 3) { var d = defaults(); c.v = 3; c.game = d.game; if (old.v !== 2) c.earn = d.earn; saveConfig(c); }
      return c;
    } catch (e) { return defaults(); }
  }
  function saveConfig(c) { try { DB.setItem(CKEY, JSON.stringify(c)); } catch (e) {} }
  var CFG = config();
  /* the four games, and how each one is spoken about */
  var WORD = {
    cards: { one: 'game', many: 'games', go: 'Play' },
    basket: { one: 'box', many: 'boxes', go: 'Open' },
    wheel: { one: 'spin', many: 'spins', go: 'Spin' },
    genna: { one: 'ball', many: 'balls', go: 'Hit' }
  };
  if (WORD[Q.get('use')]) { CFG.game = Q.get('use'); saveConfig(CFG); }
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
  /* the week: its Monday, and which days had a sale (0 is Monday) */
  var WEEK = 5;
  function weekday() { return (new Date().getDay() + 6) % 7; }
  function monday() { var d = new Date(); d.setDate(d.getDate() - weekday()); return d.getFullYear() + '-' + (d.getMonth() + 1) + '-' + d.getDate(); }
  function load() {
    var s = null;
    try { s = JSON.parse(DB.getItem(KEY) || 'null'); } catch (e) {}
    if (!s) s = { day: today(), steps: 0, boxes: [], played: {}, history: [], seen: {}, shown: {} };
    if (s.day !== today()) { s.day = today(); s.steps = 0; }
    if (!s.week || s.week.id !== monday()) s.week = { id: monday(), days: s.steps ? [weekday()] : [] };
    return s;
  }
  function save(s) { try { DB.setItem(KEY, JSON.stringify(s)); } catch (e) {} }
  var demo = Q.get('gift');
  if (demo === 'reset') { try { DB.removeItem(KEY); } catch (e) {} demo = null; }

  /* a flow from the sidebar: [sales today, play waiting, today's free one used] */
  var SCENE = { day: [0], week: [0], goal: [GOALS[0] - 1, null, 1], saved: [GOALS[0], 'common', 1], lucky: [GOALS[1], 'rare', 1], mega: [GOALS[2], 'epic', 1], full: [GOALS[2], null, 1] };
  var scene = SCENE.hasOwnProperty(demo) ? demo : null;
  if (scene) {
    var ds = load(), sc = SCENE[scene], now = weekday(); demo = null;
    ds.steps = sc[0]; ds.boxes = []; ds.played = {}; ds.shown = {}; ds.seen = {};
    if (sc[2]) { addBox(ds, 'FREE-' + ds.day, 'common', 'Free every day'); ds.played['FREE-' + ds.day] = 1; }
    if (sc[1]) addBox(ds, 'GOAL-' + ds.day + '-' + (LEVEL.indexOf(sc[1]) + 1), sc[1], 'Daily goal, ' + sc[0] + ' payments');
    ds.week.days = scene === 'week' ? [0, 1, 2, 3, 4, 5, 6].filter(function (d) { return d !== now; }).slice(0, WEEK - 1) : sc[0] ? [now] : [];
    save(ds);
  }
  /* once only: going back or reloading must not start the flow again */
  if (scene || Q.get('gift') === 'reset' || Q.get('use')) {
    var rest = new URLSearchParams(location.search); rest.delete('use'); if (!demo) rest.delete('gift'); rest = rest.toString();
    try { history.replaceState(null, '', location.pathname + (rest ? '?' + rest : '') + location.hash); } catch (e) {}
  }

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
      if (x.before < g && x.after >= g) { x.box = 'GOAL-' + s.day + '-' + (i + 1); addBox(s, x.box, LEVEL[i], 'Daily goal, ' + g + ' payments'); }
    });
    if (s.week.days.indexOf(weekday()) < 0) {
      s.week.days.push(weekday());
      if (s.week.days.length === WEEK) { x.box = 'WEEK-' + s.week.id; addBox(s, x.box, 'epic', 'Weekly goal, ' + WEEK + ' days'); }
    }
    save(s); return x;
  }
  /* the best one last */
  function waiting() { var s = load(); return s.boxes.filter(function (b) { return !s.played[b.ref]; }).sort(function (a, b) { return LEVEL.indexOf(a.tier) - LEVEL.indexOf(b.tier); }); }
  function freeReady() { return CFG.free && !load().boxes.some(function (b) { return b.ref === 'FREE-' + today(); }); }
  /* one line for a menu row: what is ready, or how far the next goal is */
  function line() {
    var n = waiting().length + (freeReady() ? 1 : 0), w = word();
    return n ? n + ' ' + (n > 1 ? w.many : w.one) + ' ready' + (w === WORD.wheel ? '' : ' to ' + w.go.toLowerCase()) : nextText(load().steps);
  }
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
    s.week.days = [weekday()]; for (var d = weekday() - 1; d >= 0 && s.week.days.length < 3; d--) s.week.days.push(d);
    s.steps = GOALS[1] + 1; s.day = today(); s.boxes = s.boxes.filter(function (b) { return !/^GOAL|^FREE/.test(b.ref); });
    addBox(s, 'GOAL-' + s.day + '-2', 'rare', 'Daily goal, ' + GOALS[1] + ' payments');
    s.history = s.history.filter(function (h) { return !/^SAMPLE/.test(h.ref); });
    [['air10', .1, 0], ['cash20', 1.1, 2], ['ticket', 1.3, 1], ['data', 2.1, 1], ['points', 2.4, 0], ['fee', 3.2, 2], ['cash100', 4.1, 2]].forEach(function (x, i) {
      var p = prize(x[0]), h = { ref: 'SAMPLE' + i, id: p.id, at: now - x[1] * day, tier: LEVEL[x[2]], from: 'Daily goal, ' + GOALS[x[2]] + ' payments', game: CFG.game, rwd: rewardRef(), title: p.title };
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
    common: { label: 'Gift', v: '--b:#dd383a;--bs:#bd2b2d;--bd:#8a1b1d;--l:#ec6361;--ls:#cc3032;--r:#ffffff;--rs:#cfd8d3' },
    rare: { label: 'Lucky', v: '--b:#2ea836;--bs:#23872a;--bd:#14521a;--l:#4cc455;--ls:#279230;--r:#ffffff;--rs:#cfd8d3' },
    epic: { label: 'Mega', v: '--b:#eef2f0;--bs:#d3dcd7;--bd:#6d8577;--l:#ffffff;--ls:#d9e1dd;--r:#dd383a;--rs:#b8292b' }
  };
  /* confetti floating around the box: x, y, turn, colour, shape (r strip, c dot, s curl) */
  var BITS = [
    [-14, 58, 24, 0, 'r'], [22, 2, -30, 1, 's'], [66, -4, 0, 0, 'c'], [172, -2, 0, 2, 'c'], [220, 4, -42, 0, 'r'],
    [254, 60, -25, 2, 's'], [-22, 118, 0, 1, 'c'], [-10, 170, -20, 3, 'r'], [262, 118, 0, 0, 'c'], [250, 168, 28, 2, 'r']
  ];
  function bits() {
    var cols = ['#ffc928', '#dd383a', '#5fd693', '#ff8f86'];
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
    var col = kind === 'ticket' ? ['', '#ffb81f', '#b87400'] : kind === 'fee' ? ['', '#dd383a', '#8f1119'] : ['', '#2ea836', '#0b5a2c'];
    return '<svg viewBox="0 0 120 120">' +
      '<rect x="16" y="22" width="88" height="88" rx="26" fill="' + col[2] + '"/><rect x="16" y="14" width="88" height="88" rx="26" fill="' + col[1] + '"/>' +
      '<path d="M30 40Q32 26 48 24" fill="none" stroke="#fff" stroke-width="6" stroke-linecap="round" opacity=".6"/>' +
      '<g transform="translate(32 30) scale(2.35)" fill="none" stroke="#fff" stroke-width="2.1" stroke-linecap="round" stroke-linejoin="round">' + ICO[kind].replace(/<\/?svg[^>]*>/g, '') + '</g></svg>';
  }

  var SPARK = 'M0 -10Q1.6 -1.6 10 0Q1.6 1.6 0 10Q-1.6 1.6 -10 0Q-1.6 -1.6 0 -10Z';
  var uid = 0;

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
      return '<g transform="rotate(' + i * 45 + ')"><path d="' + slice + '" fill="' + ['#fff', '#dd383a', '#fff', '#2ea836'][i % 4] + '"/>' +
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

  /* ---------- the Genna game ----------
     Ye Genna chewata, the Ethiopian Christmas game: a curved wooden stick and
     a leather ball. The stick waits behind the ball, swings back and hits it;
     the ball spins up to the glass, fills the screen and bursts into the
     prize. Drawn on one canvas; everything is placed by time, not by frame. */
  /* The wrap is always red. The levels differ by pattern colour, and Mega by white leather. */
  var BALL = {
    common: { skin: '#edb765', mark: '#ffffff' },
    rare: { skin: '#edb765', mark: '#ffc928' },
    epic: { skin: '#f6f3ec', mark: '#ffffff' }
  };
  function ballVars(tier) { return '--b:#dd383a;--bs:#b8292b;--r:' + BALL[tier].mark + ';--w:' + BALL[tier].skin; }
  /* the ball is a real sphere: two red bands with a row of triangles from our pattern, turned in 3D */
  function drawBall(g, x, y, r, rx, rz, col) {
    var cx = Math.cos(rx), sx = Math.sin(rx), cz = Math.cos(rz), sz = Math.sin(rz), N = 56;
    function turn(p) { var Y = p[1] * cx - p[2] * sx, Z = p[1] * sx + p[2] * cx; return [p[0] * cz - Y * sz, p[0] * sz + Y * cz, Z]; }
    function at(way, a, h) {   /* a point on band 0 or 1, h away from its middle line */
      var k = Math.sqrt(1 - h * h), c = Math.cos(a) * k, s = Math.sin(a) * k;
      return turn(way ? [h, c, s] : [c, h, s]);
    }
    g.save(); g.translate(x, y);
    g.beginPath(); g.arc(0, 0, r, 0, 6.2832); g.fillStyle = col.skin; g.fill(); g.clip();
    [0, 1].forEach(function (way) {
      var i, a, b, q;
      [[.29, '#b8292b'], [.24, '#dd383a']].forEach(function (w) {
        g.fillStyle = g.strokeStyle = w[1]; g.lineWidth = 1;
        for (i = 0; i < N; i++) {
          a = i / N * 6.2832; b = (i + 1) / N * 6.2832;
          q = [at(way, a, -w[0]), at(way, b, -w[0]), at(way, b, w[0]), at(way, a, w[0])];
          if (q[0][2] + q[2][2] < 0) continue;
          g.beginPath(); q.forEach(function (p, n) { g[n ? 'lineTo' : 'moveTo'](p[0] * r, p[1] * r); }); g.closePath(); g.fill(); g.stroke();
        }
      });
      /* the pattern: triangles pointing up and down in turn */
      g.fillStyle = g.strokeStyle = col.mark; g.lineJoin = 'round'; g.lineWidth = r * .025;
      for (i = 0; i < 24; i++) {
        a = i / 24 * 6.2832; b = i % 2 ? -.1 : .1;
        q = [at(way, a - .135, b), at(way, a + .135, b), at(way, a, -b)];
        if (q[0][2] < 0 || q[1][2] < 0 || q[2][2] < 0) continue;
        g.beginPath(); q.forEach(function (p, n) { g[n ? 'lineTo' : 'moveTo'](p[0] * r, p[1] * r); }); g.closePath(); g.fill(); g.stroke();
      }
    });
    /* flat shade on the lower right, one light mark on the upper left */
    g.beginPath(); g.arc(0, 0, r * 1.02, 0, 6.2832); g.arc(-r * .2, -r * .2, r * 1.04, 0, 6.2832, true); g.fillStyle = 'rgba(70,30,0,.2)'; g.fill('evenodd');
    g.beginPath(); g.arc(0, 0, r * .8, 3.5, 4.15); g.strokeStyle = 'rgba(255,255,255,.6)'; g.lineWidth = r * .08; g.stroke();
    g.restore();
  }
  /* the stick, hanging from its grip at 0,0; it hits at HIT, in stick lengths */
  var HIT = [-.09, .95];
  function drawStick(g, L) {
    function path() { g.beginPath(); g.moveTo(0, 0); g.bezierCurveTo(L * .02, L * .3, -L * .02, L * .55, 0, L * .76); g.bezierCurveTo(L * .015, L * .95, -L * .05, L, -L * .13, L * .985); g.bezierCurveTo(-L * .19, L * .975, -L * .225, L * .94, -L * .24, L * .9); }
    g.lineCap = g.lineJoin = 'round';
    path(); g.strokeStyle = '#8a2a1c'; g.lineWidth = L * .088; g.stroke();
    g.save(); g.translate(-L * .009, -L * .006); path(); g.strokeStyle = '#bd4a30'; g.lineWidth = L * .062; g.stroke(); g.restore();
    /* the same triangles run down the handle, between two bars */
    function mid(t) { return [L * .06 * t * (1 - t) * (1 - 2 * t) - L * .009, L * .76 * t]; }
    g.fillStyle = g.strokeStyle = '#fff'; g.lineWidth = L * .006;
    for (var i = 0; i < 13; i++) {
      var t = .15 + i * .056, d = i % 2 ? -1 : 1, a = mid(t - .03), b = mid(t + .03), c = mid(t);
      g.beginPath(); g.moveTo(a[0] + d * L * .018, a[1]); g.lineTo(b[0] + d * L * .018, b[1]); g.lineTo(c[0] - d * L * .014, c[1]); g.closePath(); g.fill(); g.stroke();
    }
    g.lineWidth = L * .011; g.lineCap = 'butt';
    [.075, .095, .87, .89].forEach(function (t) { var m = mid(t); g.beginPath(); g.moveTo(m[0] - L * .03, m[1]); g.lineTo(m[0] + L * .03, m[1]); g.stroke(); });
  }
  function gennaRig(ov, cv, tier) {
    var W = ov.clientWidth, H = ov.clientHeight, dpr = Math.min(2, window.devicePixelRatio || 1), g = cv.getContext('2d');
    var col = BALL[tier];
    var R = W * .15, foot = ov.querySelector('.gift-foot').offsetHeight, bx = W * .42, by = Math.min(H * .61, H - foot - R - 26), A0 = .5, BACK = -.04;
    var L = Math.min((by - 158) / Math.cos(A0), W * .47 / Math.sin(A0)) / .97;
    var SW = .3, HITT = .44, FLY = .85, mode = 'idle', pull = 0, t0 = performance.now(), done = null, struck = null;
    cv.width = W * dpr; cv.height = H * dpr;
    /* the grip stays still while the stick turns around it */
    var px = bx - (Math.cos(A0) * HIT[0] - Math.sin(A0) * HIT[1]) * L, py = by - (Math.sin(A0) * HIT[0] + Math.cos(A0) * HIT[1]) * L;
    function ease(u) { return 1 - Math.pow(1 - u, 3); }
    function ground() {
      g.fillStyle = 'rgba(255,255,255,.1)';
      g.beginPath(); g.moveTo(0, by - R * 1.1); g.quadraticCurveTo(W * .3, by - R * 2.5, W * .62, by - R * 1.3); g.quadraticCurveTo(W * .85, by - R * .7, W, by - R * 1.5); g.lineTo(W, H); g.lineTo(0, H); g.fill();
      g.beginPath(); g.moveTo(0, by - R * .1); g.quadraticCurveTo(W * .5, by - R * .9, W, by - R * .1); g.lineTo(W, H); g.lineTo(0, H); g.fill();
    }
    function draw(ang, k, ball, fly) {
      g.setTransform(dpr, 0, 0, dpr, 0, 0); g.clearRect(0, 0, W, H); ground();
      if (!fly) { g.fillStyle = 'rgba(70,0,0,.28)'; g.beginPath(); g.ellipse(bx + R * .12, by + R * .98, R * 1.02, R * .2, 0, 0, 6.29); g.fill(); }
      g.save(); g.translate(px, py); g.rotate(ang); g.scale(k, k); drawStick(g, L); g.restore();
      drawBall(g, ball.x, ball.y, ball.r, ball.rx, ball.rz, col);
    }
    function frame(now) {
      if (!cv.isConnected) return;
      var t = (now - t0) / 1000;
      if (mode === 'idle') {
        /* small practice swings, which show what to do */
        var c = t % 2.6, w = pull ? 0 : c < .9 ? Math.sin(c / .9 * 3.1416) * .16 : 0;
        draw(A0 + .06 - w + (BACK - A0) * pull, 1 - .12 * pull, { x: bx, y: by, r: R, rx: .5 + Math.sin(t * 1.2) * .06, rz: .35 }, 0);
      } else {
        var from = BACK * pull + (A0 + .06) * (1 - pull), ang, k = 1, u = (t - HITT) / FLY;
        if (t < SW) { ang = from + (BACK - from) * ease(t / SW); k = 1 - .12 * ease(t / SW); }
        else if (t < HITT) { var s = (t - SW) / (HITT - SW); ang = BACK + (A0 - BACK) * s * s; k = .88 + .12 * s; }
        else { ang = A0 + .62 * ease(Math.min(1, (t - HITT) / .4)); k = 1 + .08 * Math.min(1, (t - HITT) / .4); }
        if (u > 0 && struck) { struck(); struck = null; }
        if (u >= 1) { mode = 'end'; g.setTransform(1, 0, 0, 1, 0, 0); g.clearRect(0, 0, cv.width, cv.height); done(); return; }
        /* straight at the camera: size is 1 / distance, so it rushes in at the end */
        var v = Math.max(0, u), z = 1 - .82 * v, e = (1 / z - 1) / (1 / .18 - 1);
        draw(ang, k, { x: bx + (W / 2 - bx) * e, y: by + (H * .47 - by) * e - Math.sin(Math.min(1, v * 1.15) * 3.1416) * R * .9, r: R / z, rx: .5 - v * 11, rz: .35 + v * 1.4 }, v);
      }
      requestAnimationFrame(frame);
    }
    requestAnimationFrame(frame);
    return {
      pull: function (k) { if (mode === 'idle') pull = Math.max(0, Math.min(1, k)); },
      hit: function (onHit, onEnd) {
        done = onEnd; struck = onHit;
        if (window.matchMedia && matchMedia('(prefers-reduced-motion: reduce)').matches) { mode = 'end'; setTimeout(onEnd, 200); return; }
        mode = 'hit'; t0 = performance.now();
      }
    };
  }
  /* the stick and ball as a still picture, for banners and small icons */
  function gennaArt(tier) {
    return '<span class="tb gn" style="' + ballVars(tier) + '"><svg viewBox="0 0 240 230" aria-hidden="true"><ellipse cx="112" cy="212" rx="84" ry="11" fill="#000" opacity=".12"/>' +
      '<path d="M206 14C188 62 172 104 150 146C136 176 112 196 78 190C58 186 46 174 40 158" fill="none" stroke="#8a2a1c" stroke-width="27" stroke-linecap="round"/><path d="M203 13C185 61 169 102 147 144C133 173 110 192 78 187C60 183 49 172 43 158" fill="none" stroke="#bd4a30" stroke-width="18" stroke-linecap="round"/>' +
      '<path d="' + teeth([206, 14], [191, 56], [171, 98], [150, 140], 9, 6) + '" fill="#fff"/>' + ballSvg(98, 148, 62, 9) + '</svg></span>';
  }
  /* a row of triangles along a curve, as one path: n of them, h high each way */
  function teeth(p, q, s, e, n, h) {
    function at(t) {
      var u = 1 - t, f = function (i) { return u * u * u * p[i] + 3 * u * u * t * q[i] + 3 * u * t * t * s[i] + t * t * t * e[i]; };
      return [f(0), f(1)];
    }
    var d = '', i, a, b, k, nx, ny, l;
    function pt(m, side) { return (m[0] + nx * side).toFixed(1) + ' ' + (m[1] + ny * side).toFixed(1); }
    for (i = 0; i < n; i++) {
      a = at((i + .22) / (n + .5)); b = at((i + 1.28) / (n + .5)); k = i % 2 ? -h : h;
      l = Math.hypot(b[0] - a[0], b[1] - a[1]); nx = -(b[1] - a[1]) / l; ny = (b[0] - a[0]) / l;
      d += 'M' + pt(a, k) + 'L' + pt(b, k) + 'L' + pt([(a[0] + b[0]) / 2, (a[1] + b[1]) / 2], -k) + 'Z';
    }
    return d;
  }
  function ballSvg(x, y, r, n) {
    var c = 'gn' + (++uid), k = r / 50;
    return '<clipPath id="' + c + '"><circle r="50"/></clipPath><g transform="translate(' + x + ' ' + y + ') scale(' + k + ')"><g clip-path="url(#' + c + ')" fill="none"><circle r="50" style="fill:var(--w,#edb765)"/>' +
      '<g transform="rotate(-24)"><path d="M-56 -4Q0 22 56 -4M-6 -56Q22 0 -6 56" stroke-width="29" style="stroke:var(--bs)"/><path d="M-56 -4Q0 22 56 -4M-6 -56Q22 0 -6 56" stroke-width="23" style="stroke:var(--b)"/>' +
      '<path d="' + teeth([-52, -2], [-17, 13], [17, 13], [52, -2], n, 5.5) + teeth([-4, -52], [13, -17], [13, 17], [-4, 52], n, 5.5) + '" style="fill:var(--r)"/></g>' +
      '<path d="M50 -10A50 50 0 1 1 -10 50A56 56 0 0 0 50 -10Z" fill="#46200a" opacity=".16"/><path d="M-38 -14A40 40 0 0 1 -18 -36" stroke="#fff" stroke-width="5" stroke-linecap="round" opacity=".7"/></g></g>';
  }

  /* ---------- find the cards ----------
     A memory game, so that winning is not luck. The merchant knows the prize
     before starting. Every card shows for a few seconds and turns over; then the cards
     are shuffled face down, slowly enough to follow by eye, and the merchant finds
     the prize cards. A shuffle nobody could follow would make winning luck. All found wins the prize, one
     wrong card ends the game. Everybody at a level gets the same number of cards
     and the same time. In production the server keeps the places and checks each
     tap. */
  var LOOK = CFG.cards.look > 0 ? +CFG.cards.look : 3;   /* seconds the cards show */
  function level(tier) {
    var l = CFG.cards.levels[LEVEL.indexOf(tier || 'common')];
    return { grid: l.grid, find: l.find, prize: prize(demo) || prize(l.prize) };
  }
  /* 0 to n-1 in a random order */
  function mixed(n) {
    for (var a = [], i = 0, j, x; i < n; i++) a[i] = i;
    for (i = n - 1; i > 0; i--) { j = Math.floor(Math.random() * (i + 1)); x = a[i]; a[i] = a[j]; a[j] = x; }
    return a;
  }
  /* which places hold a prize card: new for every game, so nobody learns them by heart */
  function layout(l) {
    var T = l.grid * l.grid, spots = mixed(T);
    /* only the Flow Export needs known places, for its taps */
    if (demo && Q.has('export')) spots = T === 9 ? [1, 3, 8, 6] : [1, 6, 12, 11, 3, 8, 14, 0];
    return spots.slice(0, l.find);
  }
  var CROSS = '<svg viewBox="0 0 120 120"><path d="M34 34 86 86M86 34 34 86" stroke="#8b929b" stroke-width="12" stroke-linecap="round"/></svg>';
  /* The cards are red on a white page at every level; one, two or three stars
     on the back tell Gift, Lucky and Mega apart. */
  function stars(tier) {
    return [[[0, 0, 1]], [[-4.6, 4.6, .8], [4.6, -4.6, .8]], [[0, -5.6, .72], [-5.8, 4.6, .72], [5.8, 4.6, .72]]][LEVEL.indexOf(tier || 'common')].map(function (p) {
      return '<path d="' + SPARK + '" transform="translate(' + p[0] + ' ' + p[1] + ') scale(' + p[2] + ')"/>';
    }).join('');
  }
  /* one card as a drawing, w by h with its middle at 0,0 */
  function cardSvg(x, y, turn, w, h, shade, tier) {
    return '<g transform="translate(' + x + ' ' + y + ') rotate(' + turn + ')"><rect x="' + -w / 2 + '" y="' + -h / 2 + '" width="' + w + '" height="' + h + '" rx="' + w * .15 + '" style="fill:var(--' + shade + ')"/>' +
      '<rect x="' + (-w / 2 + w * .08) + '" y="' + (-h / 2 + w * .08) + '" width="' + w * .84 + '" height="' + (h - w * .16) + '" rx="' + w * .1 + '" fill="none" stroke-width="' + w * .03 + '" style="stroke:var(--r)" opacity=".7"/>' +
      '<g transform="scale(' + w * .024 + ')" style="fill:var(--r)">' + stars(tier) + '</g></g>';
  }
  function cardsBlank() { return '<svg viewBox="0 0 120 120"><rect x="22" y="4" width="76" height="106" rx="13" fill="#f3f4f5" stroke="#cfd4d9" stroke-width="3"/>' + CROSS.replace('<svg ', '<svg x="34" y="31" width="52" height="52" ') + '</svg>'; }
  function cardsArt(tier) {
    return '<span class="tb sc-art" style="' + TIERS.common.v + '"><svg viewBox="0 0 240 230" aria-hidden="true"><ellipse cx="120" cy="212" rx="90" ry="9" fill="#000" opacity=".14"/>' +
      cardSvg(68, 116, -15, 104, 142, 'bs', tier) + cardSvg(172, 116, 15, 104, 142, 'b', tier) +
      '<rect x="64" y="34" width="112" height="154" rx="17" fill="#fff" stroke="#dfe3e6" stroke-width="2.5"/>' + prizeArt(level(tier).prize.kind).replace('<svg ', '<svg x="73" y="62" width="94" height="94" ') + '</svg></span>';
  }
  /* Runs the cards. on.time(0 to 1): how much looking time is used;
     on.mix(): the shuffle starts; on.pick():
     the merchant can choose; on.tap(card, right, found) after each one. */
  function cardRig(stage, l, tier, on) {
    var calm = window.matchMedia && matchMedia('(prefers-reduced-motion: reduce)').matches, spots = layout(l), found = 0, open = false, all = [];
    var name = '<b>' + sliceName(l.prize) + '</b>', TURN = calm ? .01 : .32;
    for (var i = 0; i < l.grid * l.grid; i++) {
      var el = document.createElement('button'); el.type = 'button'; stage.appendChild(el); all.push({ el: el, i: i, f: 1 }); back(all[i]);
    }
    function back(c) { c.el.className = 'sc'; c.el.disabled = true; c.el.innerHTML = '<i></i><svg viewBox="-12 -12 24 24">' + stars(tier) + '</svg>'; c.el.setAttribute('aria-label', 'Card ' + (c.i + 1)); }
    function face(c, more) {
      var is = spots.indexOf(c.i) > -1;
      c.el.className = 'sc up' + (is ? '' : ' no') + (more || ''); c.el.innerHTML = is ? prizeArt(l.prize.kind) + name : more ? CROSS : '';
      c.el.setAttribute('aria-label', 'Card ' + (c.i + 1) + (is ? ', ' + l.prize.title : ', empty'));
    }
    function put(c) { c.el.style.transform = 'translate(' + c.x + 'px,' + c.y + 'px) scale(' + Math.max(.02, c.f).toFixed(3) + ',1)'; }
    /* The shuffle, face down: two cards at a time change places, slowly enough to
       follow, and a prize card moves every time. Drawn from the end back to the
       start, so the places where the prize cards end are any places at all. */
    function draw(n) {
      var at = spots.slice(), T = all.length, last = '', moves = [];
      while (moves.length < n) {
        var p = Math.floor(Math.random() * at.length), a = at[p], b = Math.floor(Math.random() * T), key = Math.min(a, b) + '-' + Math.max(a, b);
        if (b === a || at.indexOf(b) > -1 || key === last) continue;   /* two prize cards changing places would change nothing */
        last = key; at[p] = b; moves.unshift([a, b]);
      }
      return { from: at, moves: moves };
    }
    function shuffle(moves, done) {
      if (!moves.length) return done();
      var a = all[moves[0][0]], b = all[moves[0][1]], dx = b.x - a.x, dy = b.y - a.y, far = Math.sqrt(dx * dx + dy * dy) || 1, side = Math.min(46, far * .3);
      a.el.style.zIndex = 3; b.el.style.zIndex = 2;
      run(.62, function (u) {
        var e = u < .5 ? 2 * u * u : 1 - 2 * (1 - u) * (1 - u), up = Math.sin(u * 3.1416), ox = -dy / far * side * up, oy = dx / far * side * up;
        function go(c, k, s) { c.el.style.transform = 'translate(' + (c.x + dx * k + ox * s).toFixed(1) + 'px,' + (c.y + dy * k + oy * s).toFixed(1) + 'px) scale(' + (1 + .05 * up).toFixed(3) + ')'; }
        go(a, e, 1); go(b, -e, -1);
      }, function () {
        /* the backs are all the same: put both cards home, their places have changed hands */
        [a, b].forEach(function (c) { c.el.style.zIndex = ''; put(c); });
        run(.1, function () {}, function () { shuffle(moves.slice(1), done); });
      });
    }
    function size() {
      var g = l.grid > 3 ? 8 : 10, n = l.grid, W = stage.clientWidth, H = stage.clientHeight;
      var w = Math.floor(Math.min((W - g * (n - 1)) / n, (H - g * (n - 1)) / n / 1.3)), h = Math.floor(w * 1.3);
      all.forEach(function (c, i) {
        c.x = Math.round((W - w * n - g * (n - 1)) / 2 + (i % n) * (w + g)); c.y = Math.round((H - h * n - g * (n - 1)) / 2 + Math.floor(i / n) * (h + g));
        c.el.style.width = w + 'px'; c.el.style.height = h + 'px'; c.el.style.fontSize = Math.max(9.5, Math.min(13.5, w * .135)) + 'px'; put(c);
      });
    }
    /* step(0 to 1) for d seconds, then done() */
    function run(d, step, done) {
      var t0 = performance.now();
      (function tick() {
        if (!stage.isConnected) return;
        var u = Math.min(1, (performance.now() - t0) / 1000 / d);
        step(u);
        if (u < 1) requestAnimationFrame(tick); else if (done) done();
      })();
    }
    function turn(list, half, done) {
      var over = false;
      run(TURN, function (u) {
        if (u >= .5 && !over) { over = true; list.forEach(half); }
        list.forEach(function (c) { c.f = Math.abs(Math.cos(u * 3.1416)); put(c); });
      }, done);
    }
    function tap(c) {
      if (!open || c.el.disabled) return;
      var right = spots.indexOf(c.i) > -1; c.el.disabled = true;
      if (right) found++;
      if (!right || found === l.find) { open = false; all.forEach(function (x) { x.el.disabled = true; }); }
      if (navigator.vibrate) navigator.vibrate(right ? 25 : [40, 40, 40]);
      on.tap(c.i, right, found);
      turn([c], function (x) { face(x, right ? ' hit' : ' miss'); }, function () {
        if (open || (right && found < l.find)) return;
        /* a wrong card: show where the others were */
        var rest = right ? [] : all.filter(function (x) { return spots.indexOf(x.i) > -1 && !x.el.classList.contains('up'); });
        run(calm ? .1 : .35, function () {}, function () { turn(rest, function (x) { face(x); }, function () { run(right ? .5 : 1.4, function () {}, function () { on.end(right); }); }); });
      });
    }
    size(); window.addEventListener('resize', size);
    return { start: function () {
      /* spots: where the prize cards end. While they are shown they lie where the shuffle starts. */
      var ends = spots, plan = draw(calm ? 0 : 4 + LEVEL.indexOf(tier || 'common'));
      spots = plan.from;
      turn(all, function (c) { face(c); }, function () {
        run(LOOK, on.time, function () {
          turn(all, back, function () {
            on.mix();
            shuffle(plan.moves, function () {
              spots = ends; open = true;
              all.forEach(function (c) { c.el.disabled = false; c.el.onclick = function () { tap(c); }; });
              on.pick();
            });
          });
        });
      });
    } };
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
      /* red, with a light corner */
      '.gift-ov.is-box,.gift-ov.is-wheel{background:linear-gradient(35deg,#d12f32 0%,#dd383a 45%,#ee6260 100%);color:#fff}' +
      /* the red Gift box needs a light page to stand on; the ball is red at every level */
      '.gift-ov.is-box[data-tier=common]:not(.is-genna):not(.is-cards),.gift-ov.is-wheel[data-tier=common]{background:linear-gradient(35deg,#fff 0%,#fdeeee 45%,#f9cfcf 100%);color:#16181d}[data-tier=common]:not(.is-genna) .tb-say{background:#2ea836;color:#fff}' +
      '.is-box .gift-head h2,.is-wheel .gift-head h2{margin:0;font-size:38px;font-weight:900;line-height:1.05;letter-spacing:-.6px;color:inherit}' +
      '.is-box .gift-head p,.is-wheel .gift-head p{margin-top:8px;font-size:15px;font-weight:600;color:inherit}' +
      '.is-box .gift-foot,.is-wheel .gift-foot{color:inherit;font-size:12.5px}' +
      /* the prize shows on top of the page the merchant came from */
      '.gift-ov.reveal{background:transparent!important}' +
      '.gift-ov.reveal>:not(.gp):not(.gift-conf){opacity:0;visibility:hidden;transition:opacity .35s,visibility .35s}' +
      '.gift-ov{transition:opacity .25s,background .5s}' +
      /* what this level can hold, then the button near the thumb */
      '.gw{display:flex;justify-content:center;gap:6px;margin-bottom:20px}.gw span{flex:0 1 78px;font-size:12px;font-weight:600;line-height:15px}.gw i{display:flex;align-items:center;justify-content:center;width:46px;height:46px;margin:0 auto 6px;border-radius:50%;background:#fff}.gw svg{width:28px;height:28px;overflow:visible}' +
      '.tb-say{display:block;width:100%;height:54px;margin-bottom:12px;padding:0;border:0;border-radius:27px;background:#fff;font:inherit;font-size:18px;font-weight:900;line-height:54px;color:#16181d;text-align:center;cursor:pointer}.tb-say:focus-visible{outline:3px solid #16181d;outline-offset:-6px}' +
      '.tb-say.pulse{animation:gtPulse 1s ease-in-out infinite}' +
      '.gift-ov.is-box .gift-head{padding-top:64px}' +
      '.gift-ov.is-box .gift-stage{margin:auto 0}' +
      /* room for the open lid */
      '.gift-ov.is-box .gift-head,.is-box .gift-foot{transition:opacity .2s}.is-box.picked .gift-head,.is-box.picked .gift-foot{opacity:0;pointer-events:none}' +
      '.gift-ov.is-box .gift-foot{margin-top:0}' +
      '.gift-ov.is-box .gift-big{font:inherit;display:flex;flex-direction:column;align-items:center;width:min(310px,42vh);animation:none}' +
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
      '.gp-lbl{font-size:15px;font-weight:700;color:#16181d}' +
      '.gp-amt{margin-top:4px;font-size:76px;line-height:1;font-weight:900;color:#dd383a;letter-spacing:-2.5px;font-variant-numeric:tabular-nums}' +
      '.gp-amt small{margin-left:6px;font-size:21px;font-weight:900;letter-spacing:0}' +
      '.gp.green .gp-amt{color:#2ea836}' +
      '.gp-sub{display:flex;align-items:center;justify-content:center;gap:8px;margin-top:16px;padding:10px 12px;border-radius:12px;background:#e9f6ea;font-size:13px;font-weight:600;line-height:17px;text-align:left;color:#16181d}.gp-sub span{text-wrap:balance}.gp-sub svg{flex:0 0 18px;height:18px;border-radius:50%;background:#2ea836;fill:none;stroke:#fff;stroke-width:3;stroke-linecap:round;stroke-linejoin:round}' +
      '.gp-next{display:block;width:100%;height:44px;margin:6px 0 -12px;border:0;background:none;font:inherit;font-size:15px;font-weight:700;color:#2ea836;cursor:pointer}.gp-next:focus-visible{outline:2px solid #2ea836}' +
      '.gp-code{display:inline-block;margin-top:12px;padding:7px 16px;border:1.5px dashed #2ea836;border-radius:10px;font-size:15px;font-weight:800;letter-spacing:1px;color:#237f2a;background:#fff}' +
      '.gp-btn{position:relative;display:block;width:100%;height:54px;margin:20px 0 0;border:none;border-radius:28px;overflow:hidden;background:#2ea836;color:#fff;font:inherit;font-size:18px;font-weight:900;cursor:pointer}' +
      '.gp-btn:after{content:"";position:absolute;top:0;bottom:0;left:-40%;width:20%;transform:skewX(-20deg);background:rgba(255,255,255,.3);animation:gpShine 2.6s ease-in-out calc(var(--d) + 1s) infinite}' +
      '@keyframes gpShine{45%,100%{left:120%}}' +
      '.gp-btn:active{transform:scale(.97)}' +
      '.gp-card:focus{outline:none}.gp-btn:focus-visible{outline:3px solid #0b4f28;outline-offset:3px}' +
      /* the Genna game: the canvas is the whole screen */
      '.gift-ov.is-genna{touch-action:none;user-select:none;-webkit-user-select:none}.gn-cv{position:absolute;inset:0;width:100%;height:100%;z-index:1;pointer-events:none}' +
      '.gn-am{font-family:"Noto Sans Ethiopic","Kefa","Nyala","Ebrima",sans-serif;font-size:15px;font-weight:700}.gift-ov.is-genna .gift-head{padding-top:46px}' +
      '.is-genna .gift-foot{position:relative;z-index:2}.is-genna.picked .gift-foot,.is-genna.picked .gift-head{z-index:0}' +
      '.gift-ov.is-genna .gift-stage{flex:1;margin:0;z-index:2}.gift-ov.is-genna .gift-big{flex:1;width:100%;max-width:none}.gift-ov.auto.is-genna .gift-stage{animation:none}' +
      '.gift-ov.reveal .gn-cv{display:none}' +
      /* find the cards: the cards fill the page between the title and the button */
      '.gift-ov.is-cards.is-cards{background:#fff;color:#16181d}.gift-ov.is-cards .gift-x{background:#f1f3f4}' +
      '.gift-ov.is-cards .gift-head{padding-top:58px}.gift-ov.is-cards .gift-head p{margin-top:7px;font-size:20px;font-weight:700}' +
      '.gift-ov.is-cards .gift-stage{flex:1;min-height:0;display:block;margin:20px 20px 18px}' +
      '.sc{position:absolute;left:0;top:0;display:flex;flex-direction:column;align-items:center;justify-content:center;padding:0;border:0;border-radius:14px;background:var(--b);box-shadow:0 2px 7px rgba(60,0,0,.2);font:inherit;color:#16181d;cursor:default;will-change:transform;-webkit-tap-highlight-color:transparent}' +
      '.sc i{position:absolute;inset:6%;border:2px solid var(--r);border-radius:9px;opacity:.6}.sc svg{width:44%;fill:var(--r)}' +
      '.sc.up{background:#fff;box-shadow:0 0 0 1px #e6e9ec,0 2px 7px rgba(20,24,29,.1)}.sc.up svg{width:64%;fill:none;overflow:visible}.sc b{margin-top:5%;font-size:inherit;font-weight:800;line-height:1.15;letter-spacing:-.2px;white-space:nowrap}' +
      '.sc.no{background:#f3f4f5;color:#5f6671}.sc.no svg{width:50%}' +
      '.sc.hit{box-shadow:0 0 0 4px #ffc928,0 8px 20px rgba(60,0,0,.3)}.sc.miss{box-shadow:0 0 0 4px #b9bfc6,0 8px 20px rgba(60,0,0,.2)}' +
      '.is-cards.choose .sc{cursor:pointer}.sc:focus-visible{outline:3px solid #16181d;outline-offset:3px}.is-cards.choose .sc:active{filter:brightness(.92)}' +
      '.is-cards .gift-foot{position:relative;font-size:15px;font-weight:700}.is-cards.on-play .tb-say{visibility:hidden}' +
      '.sc-time{position:absolute;left:24px;right:24px;top:0;text-align:center;visibility:hidden}.sc-time b{display:block;font-size:34px;font-weight:900;line-height:38px;color:var(--red,#dd383a);font-variant-numeric:tabular-nums}.sc-time div{height:10px;margin-top:4px;border-radius:5px;background:#eceef0;overflow:hidden}.sc-time i{display:block;height:100%;border-radius:5px;background:var(--red,#dd383a);transform-origin:0 50%}.is-cards.looking .sc-time{visibility:visible}' +
      '.gp.none .gp-lbl{font-size:23px;font-weight:900;letter-spacing:-.4px}.gp.none .gp-txt{margin-top:8px;font-size:15px;line-height:1.4;color:#5f6671;text-wrap:balance}.gp.none .gp-btn:after{display:none}' +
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
      '.gift-ov.is-wheel .gift-stage{position:absolute;left:0;right:0;top:max(46%,300px);margin:0;height:0}' +
      '.gift-ov.is-wheel .gift-wheel{position:absolute;left:50%;top:0;width:min(540px,138vw);max-width:none;margin-left:max(-270px,-69vw);padding:0;border:none;background:none}' +
      '.gift-ov.is-wheel.reveal .gift-stage{transform:none}' +
      '.wh-swipe{position:absolute;left:0;right:0;bottom:38px;display:flex;flex-direction:column;align-items:center;font-size:20px;font-weight:900;pointer-events:none;transition:opacity .2s}' +
      '.wh-swipe svg{display:block;width:34px;height:44px;margin:0 0 4px;fill:none;stroke:currentColor;stroke-width:4;stroke-linecap:round;stroke-linejoin:round}' +
      '.wh-swipe path{animation:whUp 1.3s ease-in-out infinite}.wh-swipe path:nth-child(1){animation-delay:.3s}.wh-swipe path:nth-child(2){animation-delay:.15s}' +
      '@keyframes whUp{0%,100%{opacity:.25;transform:translateY(5px)}45%{opacity:1;transform:translateY(-3px)}}' +
      '.gift-ov.picked .wh-swipe{opacity:0}' +
      '.gift-big.gift-wheel{animation:none}' +
      '.gift-wheel:focus-visible{outline:4px solid #fff;outline-offset:4px;border-radius:50%}' +
      /* the goal: a bar with a box or wheel at each step */
      '.gl-bar{position:relative;display:block;height:10px;margin:28px 20px 26px 0;border-radius:5px;background:#e4e9e6}' +
      '.gl-bar>i{position:absolute;left:0;top:0;bottom:0;border-radius:5px;background:#2ea836;transition:width .9s cubic-bezier(.3,.9,.4,1)}' +
      '.gl-m{position:absolute;top:-20px;width:60px;margin-left:-30px;text-align:center}' +
      '.gl-m svg{display:block;width:34px;height:34px;margin:0 auto}' +
      '.gl-m em{display:block;margin-top:4px;font-style:normal;font-size:12px;font-weight:500;line-height:15px;white-space:nowrap;color:#5f6671}.gl-m em b{font-weight:800;color:#16181d}' +
      '.gl-m.off svg{stroke:none;--b:#b9c3bd!important;--bs:#a5b1aa!important;--r:#eef2f0!important;--w:#dfe4e1;--wd:#a5b1aa}' +
      '.gl-m.hit svg{animation:glHit .6s cubic-bezier(.3,1.6,.5,1) .7s both}@keyframes glHit{0%{transform:scale(1)}40%{transform:scale(1.5)}100%{transform:none}}' +
      '.gl-go{margin-left:auto;flex-shrink:0;height:36px;padding:0 18px;border:0;border-radius:18px;background:#2ea836;color:#fff;font:inherit;font-size:13.5px;font-weight:800;line-height:36px;cursor:pointer}' +
      '.gl-go{transition:transform .12s}.gl-go:active{transform:scale(.95)}.gl-go:focus-visible{outline:2px solid #2ea836;outline-offset:2px}' +
      /* the week: a day with a sale is ticked, today has a ring */
      '.wk{display:flex;justify-content:space-between}.wk>span{width:34px;text-align:center;font-size:12px;font-weight:600;line-height:15px;color:#5f6671}.wk>.now{font-weight:800;color:#16181d}' +
      '.wk i{display:flex;align-items:center;justify-content:center;width:30px;height:30px;margin:0 auto 4px;box-sizing:border-box;border:2px solid #d9dee0;border-radius:50%;background:#fff}.wk .gone i{border-color:#eceff0;background:#eceff0}' +
      '.wk .now i{border-color:#dd383a}.wk .on i{border-color:#2ea836;background:#2ea836}.wk svg{width:20px;height:20px;fill:none;stroke:#fff;stroke-width:3;stroke-linecap:round;stroke-linejoin:round}' +
      /* the small pop-up after a sale */
      '.gu{position:fixed;inset:0;z-index:390;display:flex;align-items:center;justify-content:center;padding:24px;background:rgba(0,0,0,.6);opacity:0;transition:opacity .22s;font-family:Switzer,Inter,sans-serif}.gu.on{opacity:1}' +
      '.gu-card{width:100%;max-width:320px;padding:22px 22px 18px;border-radius:28px;background:#fff;text-align:center;color:#16181d;transform:translateY(24px) scale(.94);transition:transform .32s cubic-bezier(.3,1.5,.5,1)}.gu.on .gu-card{transform:none}' +
      '.gu-art svg{display:block;width:84px;height:84px;margin:0 auto 10px;overflow:visible}' +
      '.gu-t{display:block;margin:0 -10px;font-size:17.5px;text-wrap:balance;font-weight:900;line-height:1.25;letter-spacing:-.3px}.gu-s{display:block;margin-top:5px;font-size:14px;line-height:1.35;color:#5f6671}' +
      '.gu .gl-bar{margin:38px 22px 44px 4px}' +
      '.gu-go{display:block;width:100%;height:50px;padding:0;border:0;border-radius:25px;background:#2ea836;color:#fff;font:inherit;font-size:16px;font-weight:800;cursor:pointer}.gu-go:active{transform:scale(.97)}' +
      '.gu-no{display:block;width:100%;height:44px;margin:4px 0 -8px;padding:0;border:0;background:none;color:#5f6671;font:inherit;font-size:15px;font-weight:700;cursor:pointer}' +
      '.gu button:focus-visible{outline:2px solid #0b4f28;outline-offset:2px}' +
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
      '.gift-big:focus-visible{outline:3px solid #2ea836;outline-offset:6px;border-radius:24px}' +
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
      '@media (prefers-reduced-motion:reduce){.tb-cf>g>g,.gp *,.gp,.wh-btn,.wh-swipe path,.gift-big,.gl-m svg{animation:none!important}}';
    document.head.appendChild(s);
  }

  /* ---------- the daily goal ---------- */
  function gameNow() { var g = Q.get('game') || Q.get('play'); return WORD[g] ? g : WORD[CFG.game] ? CFG.game : 'cards'; }
  function word() { return WORD[gameNow()]; }
  function playName(tier) { return TIERS[tier].label + ' ' + word().one; }
  function mini(tier) {
    if (gameNow() === 'genna') return '<svg viewBox="0 0 40 40" aria-hidden="true" style="' + ballVars(tier) + '"><path d="M35 3C31 14 27 25 20 33C15 38 7 37 4 31" fill="none" stroke-width="5" stroke-linecap="round" style="stroke:var(--wd,#b0432b)"/>' + ballSvg(18, 23, 14, 5) + '</svg>';
    if (gameNow() === 'cards') return '<svg viewBox="0 0 40 40" aria-hidden="true" style="' + TIERS.common.v + '"><rect x="6" y="5" width="20" height="28" rx="4" transform="rotate(-14 16 19)" style="fill:var(--bs)"/>' +
      '<g transform="translate(24 21) rotate(10)"><rect x="-10.500" y="-14.500" width="21" height="29" rx="4" stroke="#fff" stroke-width="1.500" style="fill:var(--b)"/><g transform="scale(.74)" style="fill:var(--r)">' + stars(tier) + '</g></g></svg>';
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
    return '<span class="gl-bar" role="img" aria-label="' + after + ' of ' + GOALS[2] + ' payments"><i style="width:' + fill(before).toFixed(1) + '%" data-to="' + fill(after).toFixed(1) + '"></i>' + GOALS.map(function (g, i) {
      return '<span class="gl-m' + (after < g ? ' off' : before < g ? ' hit' : '') + '" style="left:' + ((i + 1) * 100 / 3).toFixed(2) + '%">' + mini(LEVEL[i]) + '<em><b>' + g + '</b> ' + TIERS[LEVEL[i]].label + '</em></span>';
    }).join('') + '</span>';
  }
  function grow(root) { root.querySelectorAll('.gl-bar>i').forEach(function (e) { void e.offsetWidth; setTimeout(function () { e.style.width = e.dataset.to + '%'; }, 60); }); }
  function sales(n) { return n + (n === 1 ? ' payment' : ' payments'); }
  function nextText(n) {
    for (var i = 0; i < 3; i++) if (n < GOALS[i]) return (GOALS[i] - n) + ' more ' + (GOALS[i] - n === 1 ? 'payment' : 'payments') + ' to your ' + playName(LEVEL[i]);
    return 'All 3 goals reached today';
  }
  /* before: where the bar starts from, to show it growing */
  function goal(before) {
    css();
    var n = load().steps;
    return { steps: n, title: nextText(n), sub: n >= GOALS[2] ? 'New goals start tomorrow.' : n ? sales(n) + ' today' : 'Every payment counts.', bar: bar(before === undefined ? n : before, n) };
  }

  /* the weekly goal; when too few days are left it points to the next week */
  function week() {
    css();
    var days = load().week.days, now = weekday(), n = days.length, left = 6 - now + (days.indexOf(now) < 0 ? 1 : 0), more = WEEK - n, mega = playName('epic');
    return {
      n: n, of: WEEK, done: more < 1,
      title: more < 1 ? 'Weekly goal reached' : left < more ? 'New week starts on Monday' : more + ' more ' + (more === 1 ? 'day' : 'days') + ' to your ' + mega,
      sub: more < 1 ? 'A new week starts on Monday.' : 'Get paid on ' + WEEK + ' days in a week to earn ' + (left < more ? 'a ' + mega : 'it') + '.',
      bar: '<span class="wk" role="img" aria-label="' + n + (n === 1 ? ' day' : ' days') + ' with a payment this week. The goal is ' + WEEK + '.">' + ['M', 'T', 'W', 'T', 'F', 'S', 'S'].map(function (d, i) {
        var on = days.indexOf(i) > -1;
        return '<span class="' + (on ? 'on' : i < now ? 'gone' : '') + (i === now ? ' now' : '') + '"><i>' + (on ? '<svg viewBox="0 0 24 24"><path d="m6 12.5 4 4 8-9"/></svg>' : '') + '</i>' + d + '</span>';
      }).join('') + '</span>'
    };
  }

  /* ---------- success page ----------
     Nothing is added to the page itself. The page shows first, then every sale
     that counts gets a pop-up over it: the game when a goal is reached, else a
     small one with the way to the next goal. It waits while a receipt QR or sheet
     is open, and never shows after the merchant left the page. */
  var WAIT = 1200;
  function sold(ref, from, page, onClose) {
    var x = addSale(ref, from), key = x && (x.box || ref);
    /* once all goals are reached there is nothing more to earn today */
    if (!x || load().shown[key] || (!x.box && x.after > GOALS[2])) return;
    setTimeout(function show() {
      if (!page.isConnected || !page.getClientRects().length) return;
      if (document.hidden || document.body.classList.contains('sheet-open') || document.querySelector('.tx-qr.on,.gift-ov,.gu')) { setTimeout(show, 700); return; }
      var s = load(); s.shown[key] = 1; save(s);
      if (x.box) open({ ref: x.box, auto: true, onClose: onClose }); else progress(x, onClose);
    }, WAIT);
  }
  /* Just signed in: the best play that is ready opens by itself, an earned one
     first, else today's free one. Closing it keeps it for later. */
  function welcome(page, onClose) {
    setTimeout(function show() {
      if (!page.isConnected || document.querySelector('.gift-ov,.gu,.story')) return;   /* already playing */
      if (document.hidden || document.body.classList.contains('sheet-open')) { setTimeout(show, 700); return; }
      var w = waiting(), ref = w.length ? w[w.length - 1].ref : claimFree();
      if (ref) open({ ref: ref, auto: true, onClose: onClose });
    }, WAIT);
  }
  /* the small pop-up: a play that is ready can be used from here */
  function progress(x, onClose) {
    css();
    var w = waiting(), next = w[w.length - 1], free = !next && freeReady(), can = next || free, back = document.activeElement;
    var tier = next ? next.tier : free ? 'common' : LEVEL[GOALS.filter(function (g) { return g <= x.after; }).length];
    var ov = document.createElement('div'); ov.className = 'gu';
    ov.innerHTML = '<div class="gu-card" role="dialog" aria-modal="true" aria-label="Your rewards today"><span class="gu-art">' + mini(tier) + '</span><b class="gu-t">' + nextText(x.after) + '</b>' +
      '<span class="gu-s">' + (next ? 'Your ' + playName(tier) + ' is ready.' : free ? 'Your free ' + word().one + ' for today is ready.' : sales(x.after) + ' today') + '</span>' + bar(x.before, x.after) +
      '<button type="button" class="gu-go">' + (can ? word().go + ' now' : 'OK') + '</button>' + (can ? '<button type="button" class="gu-no">Later</button>' : '') + '</div>';
    document.body.appendChild(ov); void ov.offsetWidth; ov.classList.add('on'); grow(ov);
    var go = ov.querySelector('.gu-go'), no = ov.querySelector('.gu-no');
    function keys(e) {
      if (e.key === 'Escape') close();
      if (e.key === 'Tab') { e.preventDefault(); (no && document.activeElement === go ? no : go).focus(); }
    }
    function close() {
      document.removeEventListener('keydown', keys); ov.classList.remove('on');
      setTimeout(function () { ov.remove(); }, 250);
      if (back && back.isConnected) back.focus({ preventScroll: true });
    }
    document.addEventListener('keydown', keys);
    ov.onclick = function (e) { if (e.target === ov) close(); };
    if (no) no.onclick = close;
    go.onclick = function () { close(); if (can) play(next ? next.ref : claimFree(), onClose); };
    go.focus({ preventScroll: true });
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
  /* up to four kinds of prize that can really come out at this level */
  function inside(tier) {
    var n = LEVEL.indexOf(tier), seen = {}, name = { airtime: 'Airtime', cash: 'Cashback', data: 'Data', ticket: 'Draw ticket', points: 'Points', fee: 'Free fee' };
    PRIZES.forEach(function (p) { if (p.chance[n] > 0) seen[p.kind] = 1; });
    return '<div class="gw" aria-label="What you can win">' + Object.keys(name).filter(function (k) { return seen[k]; }).slice(0, 4).map(function (k) { return '<span><i>' + prizeArt(k) + '</i>' + name[k] + '</span>'; }).join('') + '</div>';
  }
  function open(o) {
    css();
    var s = load(), game = o.game || gameNow(), isWheel = game === 'wheel', isGenna = game === 'genna', isCards = game === 'cards', w = WORD[game];
    var box = s.boxes.filter(function (b) { return b.ref === o.ref; })[0] || { tier: o.tier || 'common', from: 'Preview' };
    if (s.played[o.ref]) return;
    var sub = /^Daily goal/.test(box.from) ? box.from.replace('Daily goal, ', '') + ' today. Well done!' : /^Weekly goal/.test(box.from) ? WEEK + ' days this week. Well done!' : box.from === 'Free every day' ? 'Your free one for today.' : 'Every ' + w.one + ' wins.';
    var lv = isCards && level(box.tier); if (isCards) sub = 'Win ' + (lv.prize.win || lv.prize.title);
    var ov = document.createElement('div');
    ov.className = 'gift-ov' + (o.auto ? ' auto' : '') + (isWheel ? ' is-wheel' : ' is-box') + (isGenna ? ' is-genna' : '') + (isCards ? ' is-cards' : '');
    ov.setAttribute('data-tier', isCards ? 'common' : box.tier);   /* the cards keep the white page */
    ov.setAttribute('role', 'dialog'); ov.setAttribute('aria-modal', 'true'); ov.setAttribute('aria-label', isWheel ? 'Spin the wheel' : isGenna ? 'Hit the Genna ball' : isCards ? 'Find the cards' : 'Open your gift box');
    ov.innerHTML = '<button type="button" class="gift-x" aria-label="Close"><svg viewBox="0 0 24 24"><path d="M6 6l12 12M18 6 6 18"/></svg></button>' +
      (isGenna ? '<canvas class="gn-cv" aria-hidden="true"></canvas>' : '') +
      '<div class="gift-head">' + (isGenna ? '<div class="gn-am" lang="am">\u12e8\u1308\u1293 \u1328\u12cb\u1273</div>' : '') + '<h2>' + (isCards ? 'Find the ' + lv.find + ' cards' : TIERS[box.tier].label + ' ' + w.one) + '</h2><p' + (isCards ? ' aria-live="polite"' : '') + '>' + sub + '</p></div>' +
      (isCards ? '<div class="gift-stage" role="group" aria-label="Cards" style="' + TIERS.common.v + '"></div><div class="gift-foot"><div class="sc-time"><b>' + LOOK + '</b><div><i></i></div></div><button type="button" class="tb-say pulse">Show the cards</button><span>You see them for ' + LOOK + (LOOK === 1 ? ' second' : ' seconds') + ', then they are shuffled.</span></div>'
        : isWheel ? '<div class="gift-foot">Slice sizes do not show the chances.</div>' +
          '<div class="gift-stage"><div class="wh-swipe"><svg viewBox="0 0 34 44" aria-hidden="true"><path d="M7 15 17 5l10 10"/><path d="M7 27 17 17l10 10"/><path d="M7 39 17 29l10 10"/></svg>Swipe up to spin</div>' +
          '<button type="button" class="gift-wheel gift-big" aria-label="Spin the wheel">' + wheel(box.tier) + '</button></div>'
        : isGenna ? '<div class="gift-stage"><button type="button" class="gift-big" aria-label="Hit the ball"></button></div>' +
          '<div class="gift-foot">' + inside(box.tier) + '<button type="button" class="tb-say pulse">Tap or swipe to hit</button>Prizes are chosen at random.</div>'
        : '<div class="gift-stage"><button type="button" class="gift-big" aria-label="Open the box">' + box2d(box.tier) + '</button></div>' +
          '<div class="gift-foot">' + inside(box.tier) + '<button type="button" class="tb-say pulse">Tap to open</button>Prizes are chosen at random.</div>');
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
    var big = ov.querySelector('.gift-big') || {}, rig = isWheel || isCards ? null : isGenna ? gennaRig(ov, ov.querySelector('.gn-cv'), box.tier) : boxRig(big.querySelector('.tb')), picked = false, fling = {}, dragged = false;
    if (isWheel) swipe();
    if (isGenna) aim();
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
      if (isGenna) {
        rig.hit(function () { if (navigator.vibrate) navigator.vibrate(30); }, function () { if (navigator.vibrate) navigator.vibrate([20, 20, 60]); reveal(pz, entry); });
        return;
      }
      var tb = big.querySelector('.tb');
      tb.querySelector('.tb-prize').innerHTML = prizeArt(pz.kind).replace('<svg ', '<svg width="108" height="108" ');
      rig.open(); if (navigator.vibrate) navigator.vibrate(18);
      setTimeout(function () { fountain(ov, tb, pz.kind === 'cash'); if (navigator.vibrate) navigator.vibrate([30, 30, 60]); }, POP * 1000);
      setTimeout(function () { reveal(pz, entry); }, 1700);
    };
    /* Genna: pulling a finger in any direction draws the stick back; letting go hits */
    function aim() {
      var p = null, far = 0;
      ov.addEventListener('pointerdown', function (e) { if (!picked && !e.target.closest('.gift-x')) { p = e; far = 0; dragged = false; } });
      ov.addEventListener('pointermove', function (e) {
        if (!p || picked) return;
        far = Math.hypot(e.clientX - p.clientX, e.clientY - p.clientY);
        if (far > 8) dragged = true;
        rig.pull(dragged ? far / 130 : 0);
      });
      function end(e) {
        if (!p || picked) return;
        p = null;
        if (e.type === 'pointerup' && far > 30) { dragged = false; big.onclick(); } else rig.pull(0);
        setTimeout(function () { dragged = false; }, 60);
      }
      ov.addEventListener('pointerup', end); ov.addEventListener('pointercancel', end);
    }
    var tap = ov.querySelector('.tb-say'); if (tap) tap.onclick = function () { big.onclick(); };
    if (isCards) cards();
    /* Find the cards: the result is saved and paid at the tap that decides it. */
    function cards() {
      var say = ov.querySelector('.gift-head p'), foot = ov.querySelector('.gift-foot span'), time = ov.querySelector('.sc-time i'), secs = ov.querySelector('.sc-time b'), entry, n = 0;
      var game = cardRig(ov.querySelector('.gift-stage'), lv, box.tier, {
        mix: function () { ov.classList.remove('looking'); ov.classList.add('mixing'); say.textContent = 'Follow the cards'; foot.textContent = 'Shuffling'; },
        time: function (u) { ov.classList.add('looking'); secs.textContent = Math.max(1, Math.ceil(LOOK * (1 - u) - .001)); time.style.transform = 'scaleX(' + (1 - u).toFixed(3) + ')'; },
        pick: function () {
          ov.classList.remove('looking', 'mixing'); ov.classList.add('choose'); say.textContent = 'Tap the ' + lv.find + ' cards'; foot.textContent = '0 of ' + lv.find + ' found';
          ov.querySelector('.sc').focus({ preventScroll: true });
        },
        tap: function (i, right, found) {
          n = found; foot.textContent = n + ' of ' + lv.find + ' found';
          if (right && n < lv.find) return;
          ov.classList.remove('choose'); say.textContent = right ? 'You found them all!' : 'Not this card';
          var st = load();
          if (right) entry = { ref: o.ref, id: lv.prize.id, at: Date.now(), tier: box.tier, from: box.from, game: 'cards', rwd: rewardRef(), title: lv.prize.title };
          if (box.from !== 'Preview') { st.played[o.ref] = 1; if (right) st.history.unshift(entry); save(st); }
        },
        end: function (right) { if (right) reveal(lv.prize, entry); else missed(n); }
      });
      tap.onclick = function () { tap.onclick = null; ov.classList.add('on-play'); say.textContent = 'Remember where they are'; foot.textContent = 'Look now'; game.start(); };
      tap.focus({ preventScroll: true });
    }
    /* a wrong card: say so plainly, and what comes next */
    function missed(n) {
      var gp = document.createElement('div'), left = box.from === 'Preview' ? [] : waiting(), more = left.length;
      gp.className = 'gp none'; gp.style.setProperty('--d', '.05s');
      gp.innerHTML = '<div class="gp-in"><div class="gp-card" tabindex="-1" role="alertdialog" aria-label="Not this time"><div class="gp-art">' + cardsBlank() + '</div>' +
        '<div class="gp-lbl">Not this time</div><div class="gp-txt">You found ' + n + ' of ' + lv.find + ' cards.<br>' + nextText(load().steps) + '.</div><button type="button" class="gp-btn">OK</button>' +
        (more ? '<button type="button" class="gp-next">' + w.go + ' the next one (' + more + ')</button>' : '') + '</div></div>';
      ov.appendChild(gp); ov.classList.add('reveal');
      gp.querySelector('.gp-btn').onclick = close;
      if (more) gp.querySelector('.gp-next').onclick = function () { var back = o.onClose; o.onClose = function () { open({ ref: left[more - 1].ref, onClose: back }); }; close(); };
      gp.querySelector('.gp-card').focus({ preventScroll: true });
    }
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
      var gp = document.createElement('div'), num = /^\d+$/.test(pz.amt) && +pz.amt > 1, left = box.from === 'Preview' ? [] : waiting(), more = left.length;
      /* red prizes get the green card so they stand out */
      gp.className = 'gp' + (pz.kind === 'fee' ? ' green' : '');
      gp.innerHTML = '<canvas class="gp-fx" aria-hidden="true"></canvas>' +
        '<div class="gp-top"><div class="gp-am" lang="am">' + (isGenna ? '\u1218\u120d\u12ab\u121d \u1308\u1293!' : '\u12a5\u1295\u12b3\u1295 \u12f0\u1235 \u12a0\u1208\u12ce\u1275!') + '</div><div class="gp-t">Congratulations!</div></div>' +
        '<div class="gp-in"><div class="gp-card" tabindex="-1" role="alertdialog" aria-label="You won ' + pz.title + '">' +
          '<div class="gp-art">' + prizeArt(pz.kind) + '</div>' +
          '<div class="gp-lbl">' + pz.label + '</div>' +
          '<div class="gp-amt"><span class="gp-n">' + pz.amt + '</span>' + (pz.unit ? '<small>' + pz.unit + '</small>' : '') + '</div>' +
          '<div class="gp-sub"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="m6 12.500 4 4 8-9"/></svg><span>' + pz.done + '</span></div>' +
          (entry.code ? '<div class="gp-code">' + entry.code + '</div>' : '') +
          '<button type="button" class="gp-btn">Done</button>' +
          (more ? '<button type="button" class="gp-next">' + w.go + ' the next one (' + more + ')</button>' : '') +
        '</div></div>';
      /* the Genna ball has just burst on the glass: the card follows at once */
      if (isGenna) gp.style.setProperty('--d', '.2s');
      ov.appendChild(gp);
      ov.classList.add('reveal');
      setTimeout(confetti, 1200); burst(gp.querySelector('.gp-fx'), pz.kind === 'cash');
      /* the amount counts up as the card lands */
      if (num && !(window.matchMedia && matchMedia('(prefers-reduced-motion: reduce)').matches)) {
        var el = gp.querySelector('.gp-n'), end = +pz.amt, t0 = performance.now() + (isGenna ? 700 : 1200);
        el.textContent = '0';
        (function up(now) {
          var t = Math.max(0, Math.min(1, (now - t0) / 800));
          el.textContent = Math.round(end * (1 - Math.pow(1 - t, 3)));
          if (t < 1) requestAnimationFrame(up);
        })(performance.now());
      }
      /* on to the prize in the Rewards page; there, or in a preview, just close */
      gp.querySelector('.gp-btn').onclick = function () {
        if (box.from === 'Preview' || /rewards(\.html)?$/.test(location.pathname)) close();
        else location.href = 'rewards.html?won=' + encodeURIComponent(o.ref);
      };
      /* the best one first, as on the home page */
      if (more) gp.querySelector('.gp-next').onclick = function () { var back = o.onClose; o.onClose = function () { open({ ref: left[more - 1].ref, onClose: back }); }; close(); };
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
      var cx = W / 2, cy = H * .5, POP = isGenna ? 0 : .55, ps = [], lines = [], t0 = 0, i, a;
      var COL = ['#ffc928', '#ffe27a', '#ffc928', '#ffffff', '#ffd95a', '#5fd693', '#ff6a5e'];
      if (!isGenna) for (i = 0; i < 32; i++) {
        a = i / 32 * 6.283 + Math.random() * .2;
        var v = (.3 + .7 * Math.sqrt(Math.random())) * 760;
        ps.push({ d: POP, vx: Math.cos(a) * v, vy: Math.sin(a) * v, k: 2.7, fall: 130, r: 4 + Math.random() * 8, rot: Math.random() * 6, vr: Math.random() * 10 - 5, life: .8 + Math.random() * .7, c: COL[i % COL.length] });
      }
      if (!isGenna) for (i = 0; i < 14; i++) lines.push({ a: i / 14 * 6.283 + Math.random() * .16, l: 110 + Math.random() * 130 });
      if (cash && !isGenna) for (i = 0; i < 7; i++) {
        a = -1.57 + (Math.random() - .5) * 2.4;
        ps.push({ d: 1.25 + Math.random() * .12, vx: Math.cos(a) * 420, vy: Math.sin(a) * (560 + Math.random() * 380), k: .7, fall: 560, r: 9 + Math.random() * 8, coin: true, rot: Math.random() * 6, vr: 5 + Math.random() * 8, life: 3 });
      }
      /* Genna stays calm: only a few pieces of the ball, no stars, lines or coins */
      if (isGenna) for (i = 0; i < 12; i++) {
        a = i / 12 * 6.283 + Math.random() * .2; var f = 500 + Math.random() * 700;
        ps.push({ d: 0, vx: Math.cos(a) * f, vy: Math.sin(a) * f, k: 2.2, fall: 420, r: 12 + Math.random() * 22, bit: .5 + Math.random() * .5, rot: Math.random() * 6, vr: Math.random() * 12 - 6, life: .7 + Math.random() * .3, c: ['#edb765', '#dd383a', '#d99845'][i % 3] });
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
          else if (p.bit) { g.rotate(p.rot + p.vr * u); g.fillStyle = p.c; g.beginPath(); g.moveTo(-p.r, -p.r * .5 * p.bit); g.quadraticCurveTo(0, -p.r * p.bit, p.r, -p.r * .3); g.lineTo(p.r * .6, p.r * .6 * p.bit); g.lineTo(-p.r * .7, p.r * .5); g.fill(); }
          else { g.rotate(p.rot + p.vr * u); drawStar(g, p.r, p.c); }
          g.restore();
        });
        g.globalAlpha = 1;
        if (live && t < 5) requestAnimationFrame(frame); else g.clearRect(0, 0, W, H);
      }
      requestAnimationFrame(frame);
    }
    function confetti() {
      if (isGenna) return;
      if (window.matchMedia && matchMedia('(prefers-reduced-motion: reduce)').matches) return;
      var cols = ['#d0241e', '#2ea836', '#f3b63f', '#2ec56d', '#dd383a', '#fff1c9'];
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
     without touching the day. */
  var playNow = Q.get('play');
  if (WORD[playNow]) {
    var go = function () { open({ ref: 'DEMO' + Date.now(), game: playNow, tier: LEVEL.indexOf(Q.get('tier')) > -1 ? Q.get('tier') : 'common' }); };
    if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', go); else setTimeout(go, 0);
  }
  return {
    sold: sold, welcome: welcome, play: play, goal: goal, week: week, grow: grow, addSale: addSale, notify: notify,
    PRIZES: PRIZES, SOURCES: SOURCES, LEVEL: LEVEL, GOALS: GOALS, SIZE: SIZE, CFG: CFG, config: config, defaults: defaults, saveConfig: saveConfig,
    prize: prize, art: prizeArt, icon: function (kind) { return ICO[kind]; }, mini: function (t) { css(); return mini(t); }, playName: playName, game: gameNow,
    box: function (tier) { css(); return box2d(tier); }, wheel: function (tier) { css(); return wheel(tier); }, rig: boxRig,
    history: function () { return load().history; }, status: status, samples: samples, DB: DB, clear: function () { try { DB.removeItem(KEY); } catch (e) {} },
    word: word, level: level, show: function (tier, game) { css(); game = game || gameNow(); return game === 'wheel' ? wheel(tier) : game === 'genna' ? gennaArt(tier) : game === 'cards' ? cardsArt(tier) : box2d(tier); },
    line: line, waiting: waiting, freeReady: freeReady, claimFree: claimFree, scene: scene
  };
})();
