/* Genna promo, 1080 x 1920. FILM.draw(g, t) paints the moment t (seconds).
   Nothing depends on the clock, so every frame can be rendered on its own. */
var FILM = (function () {
  var W = 1080, H = 1920, DUR = 19, TAU = Math.PI * 2, K = KIDS;
  var RED = '#dd383a', GREEN = '#2ea836', GOLD = '#ffc928', INK = '#16181d';
  var AM = 'Ebrima,"Noto Sans Ethiopic",Nyala,sans-serif', EN = 'Switzer,Inter,sans-serif';
  /* the moments everything (picture and sound) is timed to */
  var T = { hitL: 2.75, hitR: 3.92, trap: 4.85, hitC: 6.34, burst: 7.26, count: 7.75, zoom: 9.7, tap: 11.75, claim: 11.95, end: 14.75 };
  var IMG = {};

  /* ---------- helpers ---------- */
  function cl(v, a, b) { return v < (a || 0) ? (a || 0) : v > (b == null ? 1 : b) ? (b == null ? 1 : b) : v; }
  function mix(a, b, t) { return a + (b - a) * t; }
  function u(t, a, b) { return cl((t - a) / (b - a)); }
  var E = {
    l: function (x) { return x; }, io: function (x) { return x < .5 ? 4 * x * x * x : 1 - Math.pow(-2 * x + 2, 3) / 2; }, s: function (x) { return x * x * (3 - 2 * x); },
    i: function (x) { return x * x; }, o: function (x) { return 1 - Math.pow(1 - x, 3); }, b: function (x) { var c = 1.9; return 1 + (c + 1) * Math.pow(x - 1, 3) + c * Math.pow(x - 1, 2); },
    el: function (x) { return x <= 0 ? 0 : x >= 1 ? 1 : Math.pow(2, -9 * x) * Math.sin((x * 9 - .75) * 2.094) + 1; }
  };
  /* keys: [[time, {values}, ease into it], ...]; a missing value keeps the last one */
  function key(t, ks) {
    var st = Object.assign({}, ks[0][1]), i;
    for (i = 1; i < ks.length; i++) {
      var q = ks[i], p = ks[i - 1];
      if (t >= q[0]) { Object.assign(st, q[1]); continue; }
      if (t > p[0]) { var x = E[q[2] || 's']((t - p[0]) / (q[0] - p[0])); for (var n in q[1]) st[n] = mix(st[n] == null ? q[1][n] : st[n], q[1][n], x); }
      break;
    }
    return st;
  }
  /* like key(), but it flows through the poses instead of stopping at each one.
     Two equal poses in a row still hold. */
  function flow(t, ks) {
    var n = ks.length, st = {}, V = [], i, p, names = {};
    for (i = 0; i < n; i++) for (p in ks[i][1]) names[p] = 1;
    for (p in names) { var last = null; for (i = 0; i < n; i++) { if (ks[i][1][p] != null) last = ks[i][1][p]; V[i] = last; } for (i = n - 1; i >= 0; i--) if (V[i] == null) V[i] = V[i + 1];
      if (t <= ks[0][0]) { st[p] = V[0]; continue; } if (t >= ks[n - 1][0]) { st[p] = V[n - 1]; continue; }
      for (i = 1; t > ks[i][0]; i++); i--;
      var h = ks[i + 1][0] - ks[i][0], x = (t - ks[i][0]) / h, m0 = slope(ks, V, i), m1 = slope(ks, V, i + 1), x2 = x * x, x3 = x2 * x;
      st[p] = (2 * x3 - 3 * x2 + 1) * V[i] + (x3 - 2 * x2 + x) * h * m0 + (3 * x2 - 2 * x3) * V[i + 1] + (x3 - x2) * h * m1;
    }
    return st;
  }
  function slope(ks, V, i) {
    if (i === 0 || i === ks.length - 1) return 0;
    var a = ks[i][0] - ks[i - 1][0], b = ks[i + 1][0] - ks[i][0], s = (V[i] - V[i - 1]) / a, r = (V[i + 1] - V[i]) / b;
    return s * r <= 0 ? 0 : 3 * (a + b) / ((2 * b + a) / s + (b + 2 * a) / r);
  }
  /* a spring let go at 0: overshoots a little, then rests at 1 */
  function spring(x, f, d) { return x <= 0 ? 0 : 1 - Math.exp(-(d || 7) * x) * Math.cos((f || 13) * x); }
  /* a blink that closes and opens, not a switch */
  function blink(t, per, off) { var q = (t + off) % per; return q < .17 ? Math.sin(q / .17 * Math.PI) : 0; }
  function rnd(i) { var x = Math.sin(i * 127.1 + 11.7) * 43758.5453; return x - Math.floor(x); }
  function rr(g, x, y, w, h, r) { g.beginPath(); g.roundRect(x, y, w, h, r); }
  function text(g, s, x, y, size, col, font, weight, sp) { g.font = (weight || 900) + ' ' + size + 'px ' + (font || EN); g.fillStyle = col; g.textAlign = 'center'; g.textBaseline = 'alphabetic'; g.letterSpacing = (sp || 0) + 'px'; g.fillText(s, x, y); g.letterSpacing = '0px'; }

  /* ---------- the ball from the app ---------- */
  var COL = { skin: '#edb765', mark: '#ffffff' };
  function drawBall(g, x, y, r, rx, rz) {
    var cx = Math.cos(rx), sx = Math.sin(rx), cz = Math.cos(rz), sz = Math.sin(rz), Nn = 64;
    function turn(p) { var Y = p[1] * cx - p[2] * sx, Z = p[1] * sx + p[2] * cx; return [p[0] * cz - Y * sz, p[0] * sz + Y * cz, Z]; }
    function at(way, a, h) { var k = Math.sqrt(1 - h * h), c = Math.cos(a) * k, s = Math.sin(a) * k; return turn(way ? [h, c, s] : [c, h, s]); }
    g.save(); g.translate(x, y); g.beginPath(); g.arc(0, 0, r, 0, TAU); g.save(); g.fillStyle = COL.skin; g.fill(); g.clip();
    [0, 1].forEach(function (way) {
      var i, a, b, q;
      [[.29, '#b8292b'], [.24, '#dd383a']].forEach(function (w) {
        g.fillStyle = g.strokeStyle = w[1]; g.lineWidth = 1;
        for (i = 0; i < Nn; i++) {
          a = i / Nn * TAU; b = (i + 1) / Nn * TAU; q = [at(way, a, -w[0]), at(way, b, -w[0]), at(way, b, w[0]), at(way, a, w[0])];
          if (q[0][2] + q[2][2] < 0) continue;
          g.beginPath(); q.forEach(function (p, n) { g[n ? 'lineTo' : 'moveTo'](p[0] * r, p[1] * r); }); g.closePath(); g.fill(); g.stroke();
        }
      });
      g.fillStyle = g.strokeStyle = COL.mark; g.lineJoin = 'round'; g.lineWidth = r * .025;
      for (i = 0; i < 24; i++) {
        a = i / 24 * TAU; b = i % 2 ? -.1 : .1; q = [at(way, a - .135, b), at(way, a + .135, b), at(way, a, -b)];
        if (q[0][2] < 0 || q[1][2] < 0 || q[2][2] < 0) continue;
        g.beginPath(); q.forEach(function (p, n) { g[n ? 'lineTo' : 'moveTo'](p[0] * r, p[1] * r); }); g.closePath(); g.fill(); g.stroke();
      }
    });
    g.beginPath(); g.arc(0, 0, r * 1.02, 0, TAU); g.arc(-r * .2, -r * .2, r * 1.04, 0, TAU, true); g.fillStyle = 'rgba(70,30,0,.2)'; g.fill('evenodd');
    g.beginPath(); g.arc(0, 0, r * .8, 3.5, 4.15); g.strokeStyle = 'rgba(255,255,255,.6)'; g.lineWidth = r * .08; g.lineCap = 'round'; g.stroke(); g.restore();
    g.beginPath(); g.arc(0, 0, r, 0, TAU); g.lineWidth = Math.max(3, r * .075); g.strokeStyle = K.INK; g.stroke(); g.restore();
  }

  /* ---------- the Ethiopian highlands ----------
     Layers are drawn around the middle of the opening frame; far ones move less. */
  var watch = 0, Z0 = .56, CY0 = -790, cam = { x: 0, y: CY0, z: Z0 }, still = null;
  function layer(g, p, f) { g.save(); g.translate(W / 2, H / 2); var s = Math.pow(cam.z / Z0, p); g.scale(s, s); g.translate(-cam.x * Z0 * p, -(cam.y - CY0) * Z0 * p); f(); g.restore(); }
  /* out of focus: painted on its own sheet, then laid down soft. A little oversize, so no edge shows */
  var SHEET = {};
  function soft(g, name, px, f) {
    if (px < .5) return f(g);
    var k = g.canvas, c = SHEET[name] || (SHEET[name] = document.createElement('canvas')); if (c.width !== k.width || c.height !== k.height) { c.width = k.width; c.height = k.height; }
    var q = c.getContext('2d'), b = px * k.width / W, p = b * 3; q.setTransform(1, 0, 0, 1, 0, 0); q.clearRect(0, 0, c.width, c.height); q.setTransform(g.getTransform()); q.globalAlpha = 1; f(q);
    g.save(); g.setTransform(1, 0, 0, 1, 0, 0); g.filter = 'blur(' + b + 'px)'; g.drawImage(c, -p, -p * c.height / c.width, c.width + 2 * p, c.height + 2 * p * c.height / c.width); g.restore();
  }
  function poly(g, pts, c) { g.beginPath(); pts.forEach(function (p, i) { g[i ? 'lineTo' : 'moveTo'](p[0], p[1]); }); g.closePath(); g.fillStyle = c; g.fill(); }
  function hill(g, y, amp, seed, c, w) { g.beginPath(); g.moveTo(-1700, 1500); for (var x = -1700; x <= 1700; x += 20) g.lineTo(x, y - amp * (.55 * Math.sin(x / (w || 260) + seed) + .3 * Math.sin(x / 117 + seed * 2.3) + .15 * Math.sin(x / 61 + seed))); g.lineTo(1700, 1500); g.closePath(); g.fillStyle = c; g.fill(); }
  function cloud(g, x, y, s, a) { g.save(); g.translate(x, y); g.scale(s, s); g.globalAlpha = a; g.fillStyle = '#fff'; g.beginPath(); g.ellipse(0, 0, 130, 26, 0, 0, TAU); g.fill(); g.beginPath(); g.arc(-50, -14, 38, 0, TAU); g.arc(4, -34, 52, 0, TAU); g.arc(60, -14, 34, 0, TAU); g.fill(); g.restore(); }
  function hut(g, x, y, s) {
    g.save(); g.translate(x, y); g.scale(s, s);
    g.fillStyle = 'rgba(40,60,20,.22)'; g.beginPath(); g.ellipse(18, 4, 96, 13, 0, 0, TAU); g.fill();
    g.fillStyle = '#d9a066'; g.fillRect(-58, -66, 116, 68); g.fillStyle = '#b87f49'; g.fillRect(14, -66, 44, 68); g.strokeStyle = 'rgba(110,64,28,.45)'; g.lineWidth = 3; for (var i = -48; i < 58; i += 14) { g.beginPath(); g.moveTo(i, -62); g.lineTo(i, 0); g.stroke(); }
    g.fillStyle = '#5a321c'; g.beginPath(); g.moveTo(-18, 2); g.lineTo(-18, -34); g.quadraticCurveTo(-2, -50, 14, -34); g.lineTo(14, 2); g.fill();
    g.fillStyle = '#c99a45'; g.beginPath(); g.moveTo(0, -168); g.quadraticCurveTo(-34, -98, -94, -54); g.quadraticCurveTo(0, -36, 94, -54); g.quadraticCurveTo(34, -98, 0, -168); g.fill();
    g.fillStyle = '#a67830'; g.beginPath(); g.moveTo(0, -168); g.quadraticCurveTo(34, -98, 94, -54); g.quadraticCurveTo(60, -47, 28, -45); g.quadraticCurveTo(22, -100, 0, -168); g.fill();
    g.strokeStyle = 'rgba(110,70,20,.4)'; g.lineWidth = 2.5; [-60, -36, -12].forEach(function (a) { g.beginPath(); g.moveTo(a * .12, -150); g.quadraticCurveTo(a * .5, -100, a, -50); g.stroke(); });
    g.fillStyle = '#7a5220'; g.beginPath(); g.ellipse(0, -168, 8, 7, 0, 0, TAU); g.fill(); g.restore();
  }
  function acacia(g, x, y, s, t) {
    g.save(); g.translate(x, y); g.scale(s, s); g.transform(1, 0, Math.sin(t * 1.1 + x) * .014, 1, 0, 0); g.strokeStyle = '#6b4526'; g.lineCap = 'round'; g.lineWidth = 13; g.beginPath(); g.moveTo(0, 4); g.quadraticCurveTo(-6, -60, 6, -112); g.stroke(); g.lineWidth = 7; g.beginPath(); g.moveTo(0, -70); g.quadraticCurveTo(-30, -100, -66, -126); g.moveTo(4, -84); g.quadraticCurveTo(40, -106, 70, -132); g.stroke();
    [['#48792f', 0], ['#66993d', -11]].forEach(function (c) { g.fillStyle = c[0]; [[-70, -134, 62, 21], [6, -152, 92, 27], [78, -140, 58, 20]].forEach(function (e) { g.beginPath(); g.ellipse(e[0] + c[1] * .6, e[1] + c[1], e[2] * (c[1] ? .9 : 1), e[3] * (c[1] ? .75 : 1), 0, 0, TAU); g.fill(); }); }); g.restore();
  }
  function juniper(g, x, y, s) { g.save(); g.translate(x, y); g.scale(s, s); g.fillStyle = '#5e3e22'; g.fillRect(-5, -20, 10, 24); g.fillStyle = '#3c6b34'; g.beginPath(); g.moveTo(0, -150); g.quadraticCurveTo(40, -60, 26, -14); g.quadraticCurveTo(0, -4, -26, -14); g.quadraticCurveTo(-40, -60, 0, -150); g.fill(); g.fillStyle = '#5a8b44'; g.beginPath(); g.moveTo(0, -150); g.quadraticCurveTo(-36, -60, -24, -16); g.quadraticCurveTo(-8, -40, 0, -150); g.fill(); g.restore(); }
  /* villagers in white cotton, watching from the edge of the field */
  function cheer(t, i, all) {
    if (all) return 1; var d = rnd(i + 21) * .22, j = E.b(u(t, T.hitC + .06 + d, T.hitC + .36 + d));
    [T.hitL, T.hitR].forEach(function (h) { var q = u(t, h + .08 + d, h + .85 + d); j = Math.max(j, .42 * Math.sin(q * Math.PI)); }); return j;
  }
  function villager(g, x, y, s, i, t, all) {
    var joy = cheer(t, i, all), sp = 5.6 + rnd(i + 2) * 2.2, hop = Math.max(0, Math.sin(t * sp + i * 1.7)), b = joy * hop * 17 + (1 - cl(joy)) * (1 + Math.sin(t * 2 + i)) * 1.2, turn = all ? Math.sin(t * 2 + i) * 2 : cl((watch - x) / 260, -1, 1) * 5;
    g.save(); g.translate(x, y - b); g.scale(s, s); g.rotate(Math.sin(t * 1.7 + i * 2) * .018 + joy * Math.sin(t * sp * .5 + i) * .05);
    { g.fillStyle = 'rgba(50,60,20,.2)'; g.beginPath(); g.ellipse(6, 2 + b / s, 34, 7, 0, 0, TAU); g.fill(); }
    var sk = ['#8f4a22', '#a5592b', '#7a3d1b'][i % 3];
    /* the arms swing up from the sides and wave */
    if (joy > .03) [-1, 1].forEach(function (d) { var a = joy * 2.72 + joy * Math.sin(t * sp + i + d) * .17, sx = Math.sin(a), cy = Math.cos(a); g.strokeStyle = '#f3eef8'; g.lineWidth = 15; g.lineCap = 'round'; g.beginPath(); g.moveTo(d * 18, -88); g.lineTo(d * (18 + sx * 44), -88 + cy * 44); g.stroke(); g.fillStyle = sk; g.beginPath(); g.arc(d * (18 + sx * 55), -88 + cy * 55, 7, 0, TAU); g.fill(); });
    g.fillStyle = sk; g.fillRect(-15, -12, 9, 14); g.fillRect(6, -12, 9, 14);
    g.fillStyle = '#f6f2fa'; g.beginPath(); g.moveTo(-15, -102); g.quadraticCurveTo(-32, -92, -33, -10); g.quadraticCurveTo(0, -3, 33, -10); g.quadraticCurveTo(32, -92, 15, -102); g.fill();
    g.fillStyle = '#d5cfe2'; g.beginPath(); g.moveTo(8, -102); g.quadraticCurveTo(12, -50, 6, -6); g.quadraticCurveTo(24, -7, 33, -10); g.quadraticCurveTo(32, -92, 15, -102); g.fill();
    g.strokeStyle = [GREEN, RED, '#e0a800'][i % 3]; g.lineWidth = 5; g.beginPath(); g.moveTo(-32, -18); g.quadraticCurveTo(0, -11, 32, -18); g.stroke();
    g.translate(turn, 0); g.fillStyle = sk; g.beginPath(); g.arc(turn * .5, -116, 16, 0, TAU); g.fill();
    if (i % 2) { g.fillStyle = '#f6f2fa'; g.beginPath(); g.arc(0, -119, 19, Math.PI * .95, TAU * 1.03); g.quadraticCurveTo(26, -100, 17, -94); g.quadraticCurveTo(14, -112, 0, -128); g.quadraticCurveTo(-14, -112, -17, -94); g.quadraticCurveTo(-26, -100, -19, -116); g.fill(); }
    else { g.fillStyle = '#140d0d'; g.beginPath(); g.arc(0, -120, 17, Math.PI, TAU); g.quadraticCurveTo(0, -124, -17, -120); g.fill(); }
    g.restore();
  }
  function tuft(g, x, y, s, t, c) { g.save(); g.translate(x, y); g.scale(s, s); for (var i = -3; i <= 3; i++) { var b = Math.sin(t * 1.6 + x * .01 + i) * 4; g.beginPath(); g.moveTo(i * 5 - 4, 0); g.quadraticCurveTo(i * 8, -24, i * 13 + b, -42 + Math.abs(i) * 7); g.quadraticCurveTo(i * 8 + 5, -20, i * 5 + 4, 0); g.fillStyle = c[(i + 3) % c.length]; g.fill(); } g.restore(); }
  function bunting(g, x0, y0, x1, y1, sag, t) {
    var n = 13, i, cols = [GREEN, GOLD, RED, '#ffffff'], P = function (k) { return [mix(x0, x1, k), mix(y0, y1, k) + Math.sin(k * Math.PI) * sag]; };
    g.beginPath(); for (i = 0; i <= 30; i++) { var q = P(i / 30); g[i ? 'lineTo' : 'moveTo'](q[0], q[1]); } g.lineWidth = 3; g.strokeStyle = '#6b4526'; g.stroke();
    for (i = 0; i < n; i++) { var a = P((i + .18) / n), b = P((i + .82) / n), w = Math.sin(t * 3 + i * .9) * 7; poly(g, [a, b, [(a[0] + b[0]) / 2 + w, (a[1] + b[1]) / 2 + 50]], cols[i % 4]); }
  }
  function field(g, t, red, joy) { soft(g, 'far', (cam.z - .8) * 7, function (q) { farLand(q, t, red, joy); }); ground(g, t); }
  function farLand(g, t, red, joy) {
    var s = g.createLinearGradient(0, 0, 0, 1180);
    if (red) { s.addColorStop(0, '#cf2c30'); s.addColorStop(.5, '#dd383a'); s.addColorStop(.86, '#f08a6c'); s.addColorStop(1, '#ffd9a0'); } else { s.addColorStop(0, '#4fb0e6'); s.addColorStop(.62, '#bfe6f3'); s.addColorStop(1, '#fff0cf'); }
    g.fillStyle = s; g.fillRect(0, 0, W, H);
    layer(g, .06, function () {
      var gl = g.createRadialGradient(330, -60, 20, 330, -60, 420); gl.addColorStop(0, red ? 'rgba(255,225,150,.75)' : 'rgba(255,250,215,.95)'); gl.addColorStop(1, 'rgba(255,240,190,0)'); g.fillStyle = gl; g.fillRect(-800, -700, 1700, 1300);
      if (!red) { g.fillStyle = '#fff8dd'; g.beginPath(); g.arc(330, -60, 58, 0, TAU); g.fill(); }
      var al = red ? .16 : .9; cloud(g, -330 + t * 5, -200, 1.1, al); cloud(g, 120 + t * 4, -330, .75, al * .8); cloud(g, 470 + t * 6, -190, .9, al * .85); cloud(g, -90 + t * 3, -30, .7, al * .6);
      var bo = red ? 0 : cl((.95 - cam.z) * 4); g.globalAlpha = bo; if (bo) for (var n = 0; n < 5; n++) { var bx = -520 + t * 92 + n * 46 + rnd(n) * 20, by = -120 - n * 17 + (n % 2) * 30 - t * 9, f = Math.sin(t * 9 + n * 1.3) * 7, z = 1 - n * .07; g.beginPath(); g.moveTo(bx - 17 * z, by - f); g.quadraticCurveTo(bx - 7 * z, by - 5, bx, by); g.quadraticCurveTo(bx + 7 * z, by - 5, bx + 17 * z, by - f); g.lineWidth = 3.2 * z; g.lineCap = 'round'; g.strokeStyle = '#3f5a72'; g.stroke(); } g.globalAlpha = 1;
    });
    /* flat-topped mountains */
    layer(g, .12, function () { poly(g, [[-1300, 400], [-1300, 20], [-900, -10], [-820, 60], [-640, 60], [-590, -40], [-420, -52], [-370, 20], [-300, 40], [-250, -110], [-215, -126], [-60, -120], [-20, -40], [40, 10], [150, 20], [190, -60], [330, -72], [380, 10], [520, 30], [600, -30], [900, -40], [1300, 40], [1300, 400]], red ? '#e8806c' : '#a7c3dc'); poly(g, [[-250, -110], [-215, -126], [-60, -120], [-20, -40], [-90, -70], [-130, 60], [-190, 90]], red ? '#ee9478' : '#bdd3e6'); });
    layer(g, .2, function () { poly(g, [[-1300, 500], [-1300, 110], [-980, 90], [-900, 20], [-700, 10], [-650, 90], [-480, 120], [-430, 60], [-300, 52], [-240, 120], [-20, 130], [80, 100], [130, 20], [290, 10], [350, 90], [470, 110], [560, 60], [760, 60], [1300, 130], [1300, 500]], red ? '#cf5f55' : '#86a9bd'); });
    layer(g, .32, function () { hill(g, 150, 52, 1.2, red ? '#b8765a' : '#8fb27c'); });
    layer(g, .45, function () { hill(g, 196, 42, 3.4, red ? '#a8904f' : '#9cc06a'); [[-470, 205, .55], [-520, 212, .7], [-250, 196, .5], [250, 200, .6], [560, 190, .7], [610, 196, .55], [-820, 200, .7], [880, 200, .7]].forEach(function (j) { juniper(g, j[0], j[1], j[2]); }); hut(g, -390, 218, .72); hut(g, -300, 226, .56); hut(g, 420, 214, .66); hut(g, -760, 214, .8); hut(g, 760, 212, .8); });
    layer(g, .62, function () { hill(g, 238, 20, 5, '#a9c45f', 420); acacia(g, -590, 262, 1.15, t); acacia(g, 660, 258, 1.25, t); acacia(g, 70, 246, .62, t); for (var i = 0; i < 15; i++) { var x = -700 + i * 100 + rnd(i) * 44; if (Math.abs(x) < 90 && !red) continue; villager(g, x, 280 + rnd(i + 40) * 16, .78 + rnd(i + 9) * .16, i, t, joy); } });
  }
  function ground(g, t) {
    /* the playing field */
    layer(g, 1, function () {
      var q = g.createLinearGradient(0, 270, 0, 1000); q.addColorStop(0, '#b4c95f'); q.addColorStop(.35, '#a3bd4e'); q.addColorStop(1, '#7ea03a'); g.fillStyle = q; g.beginPath(); g.moveTo(-1800, 292); g.quadraticCurveTo(0, 262, 1800, 292); g.lineTo(1800, 1700); g.lineTo(-1800, 1700); g.fill();
      [[340, 26], [420, 34], [520, 44], [650, 56], [810, 70]].forEach(function (b, i) { g.fillStyle = i % 2 ? 'rgba(255,255,220,.10)' : 'rgba(60,90,20,.07)'; g.fillRect(-1800, b[0], 3600, b[1]); });
      g.fillStyle = '#d8b26d'; g.beginPath(); K.curve(g, [[-640, 462], [-420, 408], [-120, 384], [160, 392], [440, 402], [660, 456], [560, 520], [300, 556], [0, 572], [-320, 556], [-560, 522]], true); g.fill();
      g.fillStyle = '#e4c484'; g.beginPath(); K.curve(g, [[-520, 456], [-300, 420], [0, 408], [300, 418], [520, 458], [320, 512], [0, 530], [-340, 512]], true); g.fill();
      for (var i = 0; i < 46; i++) { var x = -1300 + rnd(i) * 2600, y = 330 + rnd(i + 99) * 620; if (Math.pow(x / 660, 2) + Math.pow((y - 475) / 100, 2) < 1.05) { g.fillStyle = '#b98f4d'; g.beginPath(); g.ellipse(x, y, 6 + rnd(i) * 7, 3.5, 0, 0, TAU); g.fill(); } else if (y < 600) tuft(g, x, y, .3 + (y - 300) / 900, t, ['#7d9d36', '#93b243', '#c9b651']); }
    });
  }
  function foreground(o, t) { soft(o, 'near', (cam.z - .72) * 15, function (g) { layer(g, 1.25, function () { for (var i = 0; i < 26; i++) { var x = -900 + i * 72 + rnd(i) * 40, y = 730 + rnd(i + 5) * 210; tuft(g, x, y, 1.1 + rnd(i + 3) * 1.1, t, ['#5f8229', '#789c34', '#94b244', '#cdb74c']); } }); }); }

  /* ---------- the players ---------- */
  var L0 = -680, R0 = 680, C0 = -40, CS = .9, CY = -70;
  /* small touches on the beat keep the ball moving while they wait */
  function touch(t) { var s = 0; [0, .5, 1].forEach(function (b) { var x = t - b; if (x >= 0 && x < .47) s = Math.max(s, x < .07 ? E.o(x / .07) : 1 - E.s((x - .07) / .4)); }); return s; }
  /* the three swings: each is simulated once, when the film loads.
     part: at rest, wound up, driving, finished, speed, damping, how early it leads the arms */
  var BACK = BODY.face(.8), SIDE_C = { ball: [262, -48, 190], to: [1, -.02, .16], bendBack: [-BACK[0] * .34, 0, -BACK[2] * .5], bendOn: [.1, 0, -.12], fin: [1.2, 1.55], hold: .62, side: 1, z: 0, part: {
    hy: [.72, .3, 1.15, 1.4, 17, .8, .1], sy: [.8, -.5, 1.05, 1.7, 21, .72, .05], x: [0, -34, 30, 44, 13, .8, .12], y: [16, 26, 40, 4, 16, .7, .1], tx: [84, 38, 74, 70, 14, .75, .06], tz: [52, 40, 62, 18, 14, .75, .06], heel: [0, 0, 12, 52, 15, .9, .02], step: [0, 34, 0, 0, 20, 1, .13, .25] } };
  var FRONT_C = { ball: [118, -48, 130], to: [.93, 0, .36], bendBack: [-.1, 0, -.22], bendOn: [.05, 0, .42], fin: [1.08, 1.1], top: 2.05, back: .95, z: 0, part: {
    hy: [0, -.62, .3, .62, 17, .8, .1], sy: [0, -1.25, .2, .9, 21, .72, .05], x: [0, -32, 14, 26, 13, .8, .12], y: [10, 22, 38, 2, 16, .7, .1], tx: [4, -34, 16, 22, 14, .75, .06], tz: [26, 6, 52, 34, 14, .75, .06], heel: [0, 0, 8, 40, 15, .9, .02], step: [0, 30, 0, 0, 20, 1, .13, .25] } };
  var SW_L = SWING(T.hitL, SIDE_C), SW_R = SWING(T.hitR, SIDE_C), SW_C = SWING(T.hitC, FRONT_C);
  function hump(t, a, b, c) { return t <= a || t >= c ? 0 : t < b ? E.s((t - a) / (b - a)) : 1 - E.s((t - b) / (c - b)); }
  function sidePose(t, tc, seenBall) {
    var l = tc === T.hitL, sw = l ? SW_L : SW_R, ph = tc, b = Math.sin(t * 4.4 + ph), w = Math.sin(t * 2.2 + ph), p = l ? touch(t) : 0, calm = 1 - u(t, tc - 1.1, tc - .8) + E.s(u(t, tc + 1.7, tc + 2.2)), h = l ? 0 : 1 - E.s(u(t, 1.8, 2.3)), f = Math.sin(t * TAU), q = (t * .8 + ph * .31) % 1, tap = !l && t > 2 && q < .3 ? Math.sin(q / .3 * Math.PI) * calm : 0;
    var o = sw.at(t, { da: p * .07, db: p * .075 - tap * .05 - h * Math.abs(f) * .06, dr: -h * Math.abs(f) * 14 - tap * 10 - 110 * hump(t, tc + .7, tc + 1.12, tc + 1.6), y: b * 3.5 * calm - h * Math.abs(f) * 12, x: w * 6 * calm + h * f * 9 + p * 10, sy: w * .05 * calm + p * .1 + h * f * .1, hy: w * .03 * calm + h * f * .08, tx: p * 8, hemX: -h * Math.cos(t * TAU) * 9 }), k = o.k;
    o.side = 1; o.feet = [[-122 + k.heel * .35, 50, k.heel + Math.max(0, -f) * 24 * h, .24 + k.heel * .0125], [92 - k.step * .5, -30, k.step + Math.max(0, f) * 24 * h, -k.step * .008]];
    o.head = -b * .012 * calm - .06 * (k.tx - 84) / 40 + (seenBall ? seenBall.head : 0) * u(t, tc + .12, tc + .35);
    o.blink = blink(t, 2.7, ph * 1.3) * (Math.abs(t - tc) < .4 ? 0 : 1); o.grit = u(t, tc - .24, tc - .1) * (1 - u(t, tc + .1, tc + .24)); o.sq = Math.max(o.grit, .55 * u(t, tc - .7, tc - .4) * (1 - u(t, tc + .1, tc + .3)));
    if (seenBall) { o.ex = seenBall.ex; o.ey = seenBall.ey; o.mood = seenBall.mood; } return o;
  }
  function frontPose(t) {
    var tc = T.hitC, b = Math.sin(t * 4.4 + 2), w = Math.sin(t * 2.2 + 1), calm = 1 - E.s(u(t, 4.4, 4.75)), up = hump(t, .5, .8, 1), kn = hump(t, .93, 1.01, 1.2), tr = hump(t, T.trap - .3, T.trap - .1, T.trap), tk = hump(t, T.trap - .06, T.trap + .03, T.trap + .3), j = t - tc - .1, joy = j > 0 ? j : 0;
    var o = SW_C.at(t, { da: tk * .05, db: -up * .16 - tr * .09 + tk * .06, dr: -up * 40 - tr * 30 + kn * 7, y: b * 4 * calm + kn * 9 + tk * 14 - up * 5, x: w * 6 * calm + tk * 5, sy: w * .06 * calm - up * .16 + kn * .08, hy: w * .03 * calm }), k = o.k;
    var e = flow(t, [[0, { ex: -7, ey: 2, head: 0 }], [.5, { ex: -7 }], [.62, { ex: 8 }], [1.32, { ex: 8 }], [1.44, { ex: -8 }], [2.8, { ex: -8, head: -.05 }], [3.45, { ex: 7, head: .05, ey: 4 }], [4, { ex: 9 }], [4.4, { ex: 6, ey: 3 }], [T.trap, { ex: 4, ey: 7, head: .04 }], [5.2, { ex: 3, ey: 7 }], [5.4, { ex: 0, ey: 0, head: 0 }], [5.62, { ex: 0, ey: 0 }], [6.05, { ex: 6, ey: 5, head: .05 }], [tc, { ex: 6, ey: 7, head: .03 }], [tc + .16, { ex: 4, ey: 5 }], [tc + .4, { ex: 0, ey: -2, head: 0 }]]);
    o.feet = [[-115 + k.heel * .3, 12 + k.heel * .5, k.heel, 0], [152 - k.step * .3, 26 + k.step * .4, k.step, 0]];
    /* the head stays on the ball while the shoulders turn under it */
    o.ex = e.ex; o.ey = e.ey; o.head = e.head - (k.tx - 4) * .0012; o.hdx = -(k.tx - 4) * .45; o.nodY = kn * 5 + tk * 8;
    [.53, 1.34, 3.3, 5.24].forEach(function (b) { o.blink = Math.max(o.blink || 0, blink(t - b + 50, 50, 0) * (t > b ? 1 : 0)); });
    o.trn = o.ex * 1.45 + (k.sy > 0 ? k.sy * 5 : k.sy * 3); o.nod = o.ey * .8 + kn * 2; o.grit = u(t, tc - .2, tc - .08) * (1 - u(t, tc + .06, tc + .15)); o.sq = Math.max(o.grit * .9, .6 * u(t, 5.5, 5.9) * (1 - u(t, tc + .06, tc + .2))); o.mood = E.s(u(t, tc + .12, tc + .4)) * .9;
    return o;
  }
  /* the end of the stick a moment ago: a soft white arc behind a fast swing */
  function trail(g, f, sw, t) {
    var a = [], i, d = .055; for (i = 0; i <= 9; i++) a.push(sw.tip(f(t - d * i / 9))); if (Math.hypot(a[0][0][0] - a[9][0][0], a[0][0][1] - a[9][0][1]) < 150) return;
    for (i = 0; i < 9; i++) { g.globalAlpha = .3 * (1 - i / 9); poly(g, [a[i][0], a[i + 1][0], a[i + 1][1], a[i][1]], '#fff'); } g.globalAlpha = 1;
  }
  /* a small dark touch under each shoe, gone when the foot leaves the ground */
  function shoes(g, o, j) { o.feet.forEach(function (f, i) { var h = f[2] + (j || 0), k = cl(1 - h / 60); if (!k) return; var p = BODY.eye([f[0], 0, f[1]]); g.fillStyle = 'rgba(60,40,5,' + .3 * k + ')'; g.beginPath(); g.ellipse(p[0] + (o.side ? 35 : i ? 22 : -22), p[1] + (o.side ? -7 : 9) + (j || 0), (o.side ? 78 : 62) * (.75 + .25 * k), 8, 0, 0, TAU); g.fill(); }); }
  function shade(g, x, y, w) { g.fillStyle = 'rgba(70,60,10,.26)'; g.beginPath(); g.ellipse(x, y, w, w * .13, 0, 0, TAU); g.fill(); }
  /* the celebration, each in their own way, on the beat of the music:
     0 dances from foot to foot, 1 hops and shakes the stick, 2 leaps and pumps it up.
     Jumps are free flight: time in the air decides the height, with one gravity for all. */
  var GRAV = 5600;
  function joyPose(t, i) {
    var bt = (t - T.burst) / .5, s = Math.sin(bt * Math.PI), l2 = Math.sin(bt * Math.PI - .7), o = { mood: 1, sc: 1, feet: 0 }, jump = 0, vy = 0, c, tilt, sy, gx, gy, gz, a, az, fx, fy, fz, x = 0, y;
    if (i === 0) {
      c = Math.pow(Math.abs(Math.cos(bt * Math.PI)), 1.5); x = s * 34; y = 6 + c * 26; tilt = s * 24; sy = l2 * .55; o.hy = s * .3;
      o.feet = [[-118, 10, Math.max(0, s) * 44, 0], [140, 10, Math.max(0, -s) * 44, 0]]; fx = -176 + l2 * 40; fy = -806 + c * 34; fz = 40 + s * 70; gx = 186 + l2 * 24; gy = -800 + c * 42; gz = 30 - s * 60; a = 3.3 + l2 * .22; az = .25 * s;
      o.hemX = -l2 * 16; o.hdx = -s * 6; o.head = -s * .06; o.trn = s * 9; o.ex = s * 4; o.nodY = c * 5;
    } else {
      var per = i === 2 ? 1 : .5, tm = i === 2 ? .46 : .3, q = (((bt * .5) / per) % 1) * per, air = q - (per - tm), k = air > 0 ? air / tm : 0, crouch; if (i === 2 && q < 0) q += per;
      jump = air > 0 ? GRAV * tm * tm / 2 * k * (1 - k) : 0; vy = air > 0 ? 1 - 2 * k : 0; var gr = per - tm, z = q / gr;
      /* landing pushes the knees down fast; then a slow load and a quick push off */
      crouch = air > 0 ? 0 : i === 2 ? .8 * Math.exp(-5.5 * z) * Math.sin(Math.min(1, z * 6) * Math.PI / 2) + 1.05 * Math.pow(Math.sin(Math.pow(cl(z), 1.7) * Math.PI), 1.4) : Math.sin(z * Math.PI) * .6; c = crouch;
      y = 4 + c * 46; tilt = Math.sin(bt * Math.PI / (per * 2)) * 14; sy = Math.sin(bt * Math.PI / (per * 2) + .6 * i) * (i === 2 ? .42 : .3); o.hy = sy * .5; var tuck = air > 0 ? Math.sin(k * Math.PI) : 0;
      o.feet = [[-112 + tuck * 14, 6, tuck * (i === 2 ? 40 : 16), 0], [128 - tuck * 10, 18, tuck * (i === 2 ? 22 : 8), 0]];
      fx = -180 + s * 18; fy = -800 - tuck * 30 + c * 60 + vy * 16; fz = 40 + Math.sin(bt * Math.PI * 2) * 40; gx = 186 + s * 6; gy = -790 - tuck * 34 + c * 62 + vy * 18; gz = 40; a = 3.3 + (i === 1 ? Math.sin(bt * Math.PI * 2) * .2 : s * .08) - vy * .05; az = i === 1 ? Math.cos(bt * Math.PI * 2) * .35 : .2 * s;
      o.hemY = vy * (air > 0 ? 15 : 0) - c * 4; o.hemX = l2 * 6; o.head = s * .05; o.trn = Math.sin(t * 1.9 + i) * 7; o.nodY = c * 9 - tuck * 4; o.nod = c * 4 - tuck * 4;
    }
    o.x = x; o.y = y; o.z = 0; o.sy = sy; o.tx = tilt; o.tz = 14; o.jump = jump; o.free = [fx, fy, fz]; o.S = BODY.unit([-Math.sin(a) * Math.cos(az), Math.cos(a) * Math.cos(az), Math.sin(az)]); o.T = BODY.flat([1, 0, .3], o.S); o.G = [gx, gy, gz]; o.hands = [0, 8]; o.blink = blink(t, 2.3, .4 + i * .7); return o;
  }

  /* ---------- the ball's journey over the field ---------- */
  var BALL_L = [L0 + SW_L.ball[0], SW_L.ball[1]], BALL_R = [R0 - SW_R.ball[0], SW_R.ball[1]], BALL_C = [C0 + CS * SW_C.ball[0], CY + CS * SW_C.ball[1]];
  /* two hops of free flight: the second is lower and slower, as gravity and the ground decide */
  function hops(k, h) { var f = .66, q = k < f ? k / f : (k - f) / (1 - f), r = (1 - f) / f; return { y: 4 * q * (1 - q) * h * (k < f ? 1 : r * r), x: k < f ? .72 * k / f : .72 + .28 * (k - f) / (1 - f) }; }
  function ballAt(t) {
    var a = BALL_L, b = BALL_R, c = BALL_C, k, y;
    if (t < T.hitL) { k = touch(t) * 42; return { x: a[0] + k, y: a[1], s: k / 48, sh: 0 }; }
    if (t < T.hitR) { k = (t - T.hitL) / (T.hitR - T.hitL); y = hops(k, 400); k = y.x; y = y.y; return { x: mix(a[0], b[0], k), y: a[1] - y, s: (t - T.hitL) * 9, sh: y }; }
    if (t < T.trap) { k = (t - T.hitR) / (T.trap - T.hitR); y = hops(k, 270); k = y.x; y = y.y; return { x: mix(b[0], c[0], k), y: mix(b[1], c[1], k) - y, s: 10.5 - (t - T.hitR) * 8, sh: y }; }
    return { x: c[0], y: c[1], s: 3.1, sh: 0 };
  }
  /* the ball flattens for a moment each time it lands */
  function squash(t) { var s = 0; [mix(T.hitL, T.hitR, .66), mix(T.hitR, T.trap, .66), T.trap].forEach(function (b) { s = Math.max(s, 1 - Math.abs(t - b) / .055); }); return s * .2; }
  function star(g, x, y, r, a) { g.save(); g.translate(x, y); g.rotate(a); g.beginPath(); for (var i = 0; i < 20; i++) { var q = i / 20 * TAU, d = i % 2 ? r * .5 : r * (i % 4 ? .85 : 1.12); g[i ? 'lineTo' : 'moveTo'](Math.cos(q) * d, Math.sin(q) * d); } g.closePath(); g.fill(); g.restore(); }
  function impact(g, x, y, t, tc, s) {
    /* a crisp flash that shrinks away, a ring and a few sparks */
    var k = (t - tc) / .26; if (k < 0 || k > 1) return; var z = k < .3 ? E.o(k / .3) : 1 - E.i((k - .3) / .7);
    g.fillStyle = GOLD; star(g, x, y, s * 1.15 * z, .3 + k * .3); g.fillStyle = '#fff'; star(g, x, y, s * .74 * z, .1 + k * .3);
    g.globalAlpha = 1 - k; g.strokeStyle = '#fff'; g.lineWidth = s * .13 * (1 - k); g.beginPath(); g.arc(x, y, s * (.5 + 1.25 * E.o(k)), 0, TAU); g.stroke(); g.globalAlpha = 1;
    g.fillStyle = '#fff'; for (var i = 0; i < 9; i++) { var a = i / 9 * TAU + .2 + rnd(i) * .3, d = s * (.8 + (1.3 + rnd(i + 3)) * E.o(k)), l = s * .5 * (1 - k), n = 6 * (1 - k), c = Math.cos(a), q = Math.sin(a); poly(g, [[x + c * d, y + q * d], [x + c * (d + l * .5) - q * n, y + q * (d + l * .5) + c * n], [x + c * (d + l), y + q * (d + l)], [x + c * (d + l * .5) + q * n, y + q * (d + l * .5) - c * n]], '#fff'); }
  }
  function dust(g, x, y, t, tc, dir, s) { var k = (t - tc) / .7; if (k < 0 || k > 1) return; for (var i = 0; i < 9; i++) { var v = .4 + rnd(i) * .9; g.globalAlpha = .55 * (1 - k); g.fillStyle = i % 2 ? '#e9cf9a' : '#cfa764'; g.beginPath(); g.arc(x + dir * E.o(k) * 170 * v * s + (rnd(i + 7) - .5) * 40, y - E.o(k) * 70 * rnd(i + 3) * s, (12 + 24 * E.o(k)) * v * s, 0, TAU); g.fill(); } g.globalAlpha = 1; }

  /* ---------- part 1: the match ---------- */
  function match(g, t) {
    /* the camera comes down from the sky, goes with the ball, and leans a little into each move */
    var c = flow(t, [[-.9, { x: 0, y: -1130, z: .5, r: 0 }], [1.5, { x: -16, y: -778, z: .59, r: 0 }], [2.05, { r: -.016 }], [2.4, { x: -500, y: -505, z: 1.1 }], [2.82, { x: -480, y: -505, z: 1.13, r: 0 }], [3.25, { r: .022 }], [3.62, { x: 470, y: -520, z: 1.08 }], [4.02, { x: 480, y: -505, z: 1.13, r: 0 }], [4.42, { r: -.02 }], [4.8, { x: 10, y: -490, z: 1.14 }], [5.3, { x: -10, y: -495, z: 1.2, r: 0 }], [6.2, { x: -30, y: -505, z: 1.38, r: -.03 }], [T.hitC, { z: 1.24, r: 0 }], [T.hitC + .22, { r: .018 }], [7.3, { z: 1.12, y: -540, r: 0 }]]);
    cam = still ? Object.assign({}, still) : c; var sh = Math.max(0, 1 - (t - T.hitC) / .35) * (t >= T.hitC ? 1 : 0) * 13 + Math.max(0, 1 - Math.abs(t - T.hitL - .05) / .12) * 5 + Math.max(0, 1 - Math.abs(t - T.hitR - .05) / .12) * 5; cam.x += Math.sin(t * 95) * sh; cam.y += Math.cos(t * 83) * sh;
    if (!still) { cam.x += Math.sin(t * 1.3) * 5; cam.y += Math.sin(t * 1.7 + 1) * 4; }
    var ro = cam.r || 0, rs = 1 + Math.abs(ro) * 1.85; g.save(); g.translate(W / 2, H / 2); g.rotate(ro); g.scale(rs, rs); g.translate(-W / 2, -H / 2);
    /* the world holds its breath for a moment on the big hit */
    var kt = t < T.hitC ? t : Math.max(T.hitC, t - .07), b = ballAt(t); watch = t < T.hitC ? b.x : 0;
    field(g, t, false, false);
    g.save(); g.translate(W / 2, H / 2); g.scale(cam.z, cam.z); g.translate(-cam.x, -cam.y);
    g.save(); g.translate(0, 0); bunting(g, -1050, -1010, 40, -1035, 120, t); bunting(g, 40, -1035, 1080, -1010, 120, t + 1); g.restore();
    var pc = frontPose(kt); shade(g, C0 + 20 + pc.x, CY + 6, 200);
    g.save(); g.translate(C0, CY); g.scale(CS, CS); shoes(g, pc); trail(g, frontPose, SW_C, kt); BODY.draw(g, pc, RED); g.restore();
    /* eyes of the side players follow the ball */
    function look(x0, d) { return { ex: cl(((b.x - x0) * d - 330) / 90, -7, 3), ey: cl((b.y + 300) / 60, -5, 4), head: -.15 * cl((-48 - b.y) / 330) * cl(((b.x - x0) * d) / 700) }; }
    /* pleased after a good hit, then set again, then overjoyed */
    function face(tc) { return Math.max(E.s(u(t, T.hitC + .15, T.hitC + .5)), .5 * E.s(u(t, tc + .22, tc + .5)) * (1 - E.s(u(t, tc + 1.3, tc + 1.7)))); }
    function drawSide(x, m, tc, d, trim) {
      var f = function (q) { return sidePose(q, tc); }, k = sidePose(t, tc, Object.assign(look(x, d), { mood: face(tc) })); shade(g, x - d * 14 + d * k.x * .6, 8, 215); g.save(); g.translate(x, 0); g.scale(m, 1);
      shoes(g, k); trail(g, f, tc === T.hitL ? SW_L : SW_R, t); BODY.draw(g, k, trim); g.restore();
    }
    drawSide(L0, 1, T.hitL, 1, GREEN); drawSide(R0, -1, T.hitR, -1, GOLD);
    dust(g, BALL_C[0] - 20, BALL_C[1] + 46, t, 1, 1, .32);
    dust(g, BALL_L[0], BALL_L[1] + 44, t, T.hitL, 1, 1); dust(g, BALL_R[0], BALL_R[1] + 44, t, T.hitR, -1, 1); dust(g, b.x, BALL_C[1] + 44, t, T.trap, 1, .6); dust(g, BALL_C[0], BALL_C[1] + 44, t, T.hitC, 1, 1.3);
    if (t < T.hitC) {
      var gy = 46 + (t < T.trap ? mix(BALL_L[1], BALL_C[1], u(t, T.hitR, T.trap)) : BALL_C[1]), q = 1 - Math.min(.5, b.sh / 700); g.globalAlpha = q; shade(g, b.x + 6, gy, 54 * q); g.globalAlpha = 1;
      if (b.sh > 4 || (t > T.hitL && t < T.trap)) for (var i = 6; i > 0; i--) { var p = ballAt(t - i * .016); if (t - i * .016 < T.hitL) continue; g.globalAlpha = .035 * (7 - i); g.fillStyle = '#fff'; g.beginPath(); g.arc(p.x, p.y, 46 - i * 4, 0, TAU); g.fill(); } g.globalAlpha = 1;
      var sq = squash(t); g.save(); g.translate(b.x, b.y + 48); g.scale(1 + sq * .8, 1 - sq); drawBall(g, 0, -48, 48, .5, .35 + b.s); g.restore();
    }
    impact(g, BALL_L[0] - 20, BALL_L[1], t, T.hitL, 95); impact(g, BALL_R[0] + 20, BALL_R[1], t, T.hitR, 95); impact(g, BALL_C[0] - 10, BALL_C[1], t, T.hitC, 150);
    g.restore(); foreground(g, t);
    /* the tense second before the swing: the edges darken */
    var dk = E.s(u(t, 5.4, 6.1)) * (1 - u(t, T.hitC, T.hitC + .1)); if (dk) { var v = g.createRadialGradient(W / 2, 940, 420, W / 2, 940, 1150); v.addColorStop(0, 'rgba(60,8,10,0)'); v.addColorStop(1, 'rgba(60,8,10,' + .72 * dk + ')'); g.fillStyle = v; g.fillRect(0, 0, W, H); }
    /* straight at the glass: size is 1 / distance, so it rushes in at the end */
    if (t >= T.hitC) {
      var v2 = cl((t - T.hitC - .05) / (T.burst - T.hitC - .05)), z = 1 - .957 * v2, e = (1 / z - 1) / (1 / .043 - 1), x0 = W / 2 + (b.x - cam.x) * cam.z, y0 = H / 2 + (b.y - cam.y) * cam.z, R = 48 * cam.z / z;
      var bx = mix(x0, W / 2, Math.min(1, e * 3 + v2 * .4)), by = mix(y0, 900, Math.min(1, e * 3 + v2 * .3)) - Math.sin(v2 * Math.PI) * 230;
      if (v2 > .08) { g.save(); g.translate(bx, by); for (var j = 0; j < 26; j++) { var an = j / 26 * TAU + rnd(j), d0 = R * (1.15 + rnd(j + 5) * .4) + 30, ln = 160 + 520 * rnd(j + 9); g.globalAlpha = .5 * v2; poly(g, [[Math.cos(an - .012) * d0, Math.sin(an - .012) * d0], [Math.cos(an + .012) * d0, Math.sin(an + .012) * d0], [Math.cos(an) * (d0 + ln), Math.sin(an) * (d0 + ln)]], '#fff'); } g.restore(); }
      drawBall(g, bx, by, R, .5 - v2 * 9.2, .35 + v2 * 1.4);
    }
    /* low sun over everything */
    var sl = g.createRadialGradient(900, 620, 60, 900, 620, 1250); sl.addColorStop(0, 'rgba(255,214,120,.42)'); sl.addColorStop(1, 'rgba(255,214,120,0)'); g.save(); g.globalCompositeOperation = 'soft-light'; g.fillStyle = sl; g.fillRect(0, 0, W, H); g.restore();
    g.restore(); title(g, t);
  }
  function title(g, t) {
    var a = spring(t - .12, 11, 7.5), n = spring(t - .24, 11, 7), o = E.i(u(t, 1.7, 2)); if (a <= 0 || o >= 1) return;
    g.save(); g.globalAlpha = 1 - o; g.translate(W / 2, 335 - o * 120);
    g.save(); g.translate(0, -165); g.scale(a, a); g.drawImage(IMG.logo, -170, -52.8, 340, 105.6); g.restore();
    if (n > 0) { g.scale(n, n); g.rotate((1 - Math.min(1, n)) * -.12); g.shadowColor = 'rgba(80,10,10,.28)'; g.shadowBlur = 30 * g.canvas.width / W; g.shadowOffsetY = 12 * g.canvas.width / W; rr(g, -350, -75, 700, 190, 95); g.fillStyle = RED; g.fill(); g.shadowColor = 'transparent';
      g.save(); rr(g, -350, -75, 700, 190, 95); g.clip(); sheen(g, u(t, .8, 1.4), -350, -75, 700, 190, .3); g.restore();
      text(g, 'የገና ጨዋታ', 0, 57, 112, '#fff', AM, 700); }
    g.restore();
  }
  /* a slanted band of light that passes once over x, y, w, h */
  function sheen(g, k, x, y, w, h, a) { if (k <= 0 || k >= 1) return; var b = h * .55, p = mix(x - b * 2, x + w + b * 2, E.s(k)), q = g.createLinearGradient(p - b, 0, p + b, h * .35); q.addColorStop(0, 'rgba(255,255,255,0)'); q.addColorStop(.5, 'rgba(255,255,255,' + a + ')'); q.addColorStop(1, 'rgba(255,255,255,0)'); g.fillStyle = q; g.fillRect(x, y, w, h); }

  /* ---------- the phone: real screens of the app ---------- */
  var SW = 390, SH = 844;
  function im(g, n) { g.drawImage(IMG[n], 0, 0, SW, SH); }
  /* draw one captured layer scaled around its own middle */
  function part(g, n, r, s, o, rot, dy) { if (o <= 0) return; g.save(); g.globalAlpha *= cl(o); var cx = r[0] + r[2] / 2, cy = r[1] + r[3] / 2; g.translate(cx, cy + (dy || 0)); g.rotate(rot || 0); g.scale(Array.isArray(s) ? s[0] : s, Array.isArray(s) ? s[1] : s); g.translate(-cx, -cy); im(g, n); g.restore(); }
  function screen(g, t) {
    var R = IMG.rects.R, row = IMG.rects.row, close = u(t, T.claim, T.claim + .3), at = T.claim + .46, open = E.io(u(t, T.claim + .16, at + .06)), land = u(t, at, at + .45);
    im(g, 'before');
    if (t >= T.claim) {
      /* everything outside the list changes while the screen is still dark */
      g.save(); g.globalAlpha = E.s(u(t, T.claim, T.claim + .16)); g.beginPath(); g.rect(0, 0, SW, 508); g.rect(0, 742, SW, SH - 742); g.clip(); im(g, 'after'); g.restore();
      /* the wins make room for the new one */
      var y0 = row[1], h3 = 180;
      g.save(); g.beginPath(); g.rect(18, y0, SW - 36, h3 - 1); g.clip(); g.fillStyle = '#fff'; g.fillRect(18, y0, SW - 36, h3); g.save(); g.translate(0, open * row[3]); g.beginPath(); g.rect(0, y0, SW, h3 - 1); g.clip(); im(g, 'before'); g.restore();
      if (t > at) { g.beginPath(); g.rect(18, y0, SW - 36, row[3]); g.clip(); g.globalAlpha = cl(land * 3); g.translate(0, (1 - E.b(cl(land * 1.4))) * 8); im(g, 'after'); } g.restore();
      if (t > at) { g.save(); g.beginPath(); g.rect(18, 512, SW - 36, y0 - 514); g.clip(); var hp = 1 + .1 * Math.sin(cl(land) * Math.PI); g.translate(60, 530); g.scale(hp, hp); g.translate(-60, -530); im(g, 'after'); g.restore(); }
      /* its row lights up, then "Paid" gets a small bounce */
      var h = E.o(u(t, at + .05, at + .35)), pb = u(t, at + .3, at + .75);
      if (h) { g.save(); g.globalAlpha = h * .95; rr(g, row[0] + 4, row[1] - 1, row[2] - 8, row[3] + 2, 12); g.fillStyle = 'rgba(46,168,54,' + .1 * h * (1 - u(t, at + .5, at + 1.2)) + ')'; g.fill(); g.lineWidth = 2.4; g.strokeStyle = GREEN; g.stroke(); g.restore(); }
      if (pb > 0 && pb < 1) { var s = 1 + .3 * Math.sin(pb * Math.PI), cx = row[4] + row[6] / 2, cy = row[5] + row[7] / 2; g.save(); g.fillStyle = '#fff'; g.fillRect(row[4] - 3, row[5] - 3, row[6] + 6, row[7] + 6); g.translate(cx, cy); g.scale(s, s); g.beginPath(); g.roundRect(-row[6] / 2, -row[7] / 2, row[6], row[7], 12); g.clip(); g.drawImage(IMG.after, row[4] * 3, row[5] * 3, row[6] * 3, row[7] * 3, -row[6] / 2, -row[7] / 2, row[6], row[7]); g.restore(); }
    }
    if (t >= at) return;
    g.save(); g.save(); g.globalAlpha = 1 - E.s(u(t, T.claim + .04, at)); g.fillStyle = 'rgba(0,0,0,.8)'; g.fillRect(0, 0, SW, SH); g.restore();
    /* confetti falls behind the card, so the words stay clear */
    var AR = R['gp-art'], ax = AR[0] + AR[2] / 2, ay = AR[1] + AR[3] / 2, glowIn = E.o(u(t, T.burst + .2, T.burst + .7)) * (1 - u(t, T.claim, T.claim + .15));
    if (glowIn > 0) { g.save(); g.translate(ax, ay); g.rotate((t - T.burst) * .22); g.globalAlpha = .13 * glowIn; for (var ri = 0; ri < 14; ri++) { var r0 = ri / 14 * TAU, lg = 640 * glowIn; poly(g, [[0, 0], [Math.cos(r0 - .1) * lg, Math.sin(r0 - .1) * lg], [Math.cos(r0 + .1) * lg, Math.sin(r0 + .1) * lg]], '#ffd75e'); } g.restore(); }
    coins(g, t, ax, ay);
    if (t < T.zoom + 1) { g.save(); g.setTransform(g.canvas.width / W, 0, 0, g.canvas.height / H, 0, 0); confetti(g, t, T.burst + .05, 130, 3, 900); g.restore(); }
    var b = T.burst, c = R['gp-card'], ci = t - b - .06, cs = Math.max(0, spring(ci, 11, 7.5)), out = u(t, T.claim, at), go = E.i(u(out, .16, 1));
    part(g, 'top', R['gp-top'], Math.max(0, spring(t - b - .34, 12, 8)), Math.min(u(t, b + .34, b + .46), 1 - u(t, T.claim, T.claim + .12)), 0, -20 * out);
    /* on Done the card draws back a little, then shrinks along a curve into its place in the list */
    var cz = cs * (out ? (1 + .04 * Math.sin(cl(out / .3) * Math.PI)) * mix(1, .1, go) : 1); g.globalAlpha = 1 - u(go, .82, 1);
    g.save(); g.translate(mix(c[0] + c[2] / 2, 42, go) + 60 * Math.sin(go * Math.PI), mix(c[1] + c[3] / 2, row[1] + 30, go)); g.rotate(-.16 * Math.sin(go * Math.PI)); g.scale(cz, cz); g.translate(-c[0] - c[2] / 2, -c[1] - c[3] / 2);
    im(g, 'card');
    var tp = t >= T.tap - .02 ? 1 - .06 * Math.sin(cl((t - T.tap + .02) / .22) * Math.PI) : 1 + (t > 10.9 ? .022 * Math.sin((t - 10.9) * 7) : 0); part(g, 'btn', R['gp-btn'], tp, 1);
    if (t > T.tap && t < T.tap + .45) { var k = (t - T.tap) / .45, q = R['gp-btn']; g.save(); rr(g, q[0], q[1], q[2], q[3], 28); g.clip(); g.globalAlpha *= .4 * (1 - k); g.fillStyle = '#fff'; g.beginPath(); g.arc(243, 604, 200 * E.o(k), 0, TAU); g.fill(); g.restore(); }
    if (t < T.zoom) { var bq = R['gp-btn']; g.save(); rr(g, bq[0], bq[1], bq[2], bq[3], 28); g.clip(); sheen(g, u(t, 8.95, 9.6), bq[0], bq[1], bq[2], bq[3], .38); g.restore(); }
    /* the amount counts up, set like the app's own number */
    var n = Math.round(100 * E.o(u(now == null ? t : now, T.count, T.count + .75))), pop = 1 + .12 * Math.sin(u(t, T.count + .7, T.count + 1) * Math.PI), N = R['gp-n'], A = R['gp-amt'];
    g.save(); g.translate(195, A[1] + 38); g.scale(pop, pop); g.translate(-195, -A[1] - 38); im(g, 'unit'); g.font = '900 76px ' + EN; g.letterSpacing = '-2.5px'; g.fillStyle = RED; g.textAlign = 'right'; g.textBaseline = 'alphabetic'; g.fillText(String(n), N[0] + N[2], A[1] + 65); g.letterSpacing = '0px'; g.restore();
    part(g, 'art', R['gp-art'], Math.max(0, spring(t - b - .26, 12, 7)), u(t, b + .26, b + .32), Math.sin(t * 2.6) * .07, Math.sin(t * 2.6) * -3);
    /* glints on the gold */
    if (!out) [[-52, -10, 0, 1], [48, -30, .45, .8], [58, 16, .9, 1.1], [-34, -38, 1.3, .7]].forEach(function (p) { var q = (t - b - .7 - p[2]) / 1.7; if (q < 0) return; q = (q % 1) * 3; if (q > 1) return; glint(g, ax + p[0], ay + p[1], 13 * p[3] * Math.sin(q * Math.PI), q * .8); });
    g.restore(); g.restore();
  }
  function glint(g, x, y, r, a) { g.save(); g.translate(x, y); g.rotate(a); g.beginPath(); for (var i = 0; i < 8; i++) { var q = i / 8 * TAU, d = i % 2 ? r * .2 : r; g[i ? 'lineTo' : 'moveTo'](Math.cos(q) * d, Math.sin(q) * d); } g.closePath(); g.fillStyle = '#fff'; g.fill(); g.restore(); }
  /* coins thrown up from behind the card */
  function coins(g, t, x0, y0) {
    for (var i = 0; i < 16; i++) {
      var k = t - T.burst - .28 - rnd(i + 50) * .22; if (k < 0) continue; var d = i % 2 ? 1 : -1, vx = d * (105 + 190 * rnd(i + 51)), vy = -(250 + 250 * rnd(i + 52)), x = x0 + vx * k, y = y0 + 20 + vy * k + 460 * k * k; if (y > 900) continue;
      var f = Math.cos(k * (5 + 5 * rnd(i + 53)) + i), r = 11 + 5 * rnd(i + 54), w = Math.max(.12, Math.abs(f)); g.save(); g.translate(x, y); g.rotate(d * k * .9);
      g.beginPath(); g.ellipse(2.4 * (f > 0 ? 1 : -1) * (1 - w), 0, r * w + 1, r, 0, 0, TAU); g.fillStyle = '#b87503'; g.fill(); g.beginPath(); g.ellipse(0, 0, r * w, r, 0, 0, TAU); g.fillStyle = '#ffc928'; g.fill(); g.beginPath(); g.ellipse(0, 0, r * w * .68, r * .68, 0, 0, TAU); g.lineWidth = 1.8; g.strokeStyle = '#d99a0c'; g.stroke(); g.restore();
    }
  }
  function confetti(g, t, t0, n, seed, y0) {
    var cols = [RED, GREEN, GOLD, '#ffffff', '#5fd693'];
    for (var i = 0; i < n; i++) {
      var k = t - t0 - rnd(i + seed) * .18; if (k < 0) continue; var a = rnd(i + seed + 1) * TAU, v = 500 + rnd(i + seed + 2) * 1100, dr = (1 - Math.exp(-2.6 * k)) / 2.6;
      var x = W / 2 + Math.cos(a) * v * dr * 1.05 + Math.sin(k * 3 + i) * 18, y = y0 + Math.sin(a) * v * dr * 1.5 - 160 * dr + 150 * k * k; if (y > H + 40) continue;
      g.save(); g.translate(x, y); g.rotate(a + k * (3 + rnd(i) * 5)); g.scale(1, Math.cos(k * 6 + i)); g.fillStyle = cols[i % 5]; var s = 11 + rnd(i + 8) * 13;
      if (i % 3 === 0) poly(g, [[-s, s * .8], [s, s * .8], [0, -s]], cols[i % 5]); else if (i % 3 === 1) g.fillRect(-s * .8, -s * .45, s * 1.6, s * .9); else { g.beginPath(); g.arc(0, 0, s * .6, 0, TAU); g.fill(); } g.restore();
    }
  }
  function redStage(g, t) {
    var s = g.createLinearGradient(0, H, W, 0); s.addColorStop(0, '#d12f32'); s.addColorStop(.45, '#dd383a'); s.addColorStop(1, '#f27a74'); g.fillStyle = s; g.fillRect(0, 0, W, H);
    g.fillStyle = 'rgba(255,255,255,.09)'; g.beginPath(); g.moveTo(0, 1230); g.quadraticCurveTo(330, 1010, 670, 1200); g.quadraticCurveTo(900, 1320, 1080, 1150); g.lineTo(W, H); g.lineTo(0, H); g.fill(); g.beginPath(); g.moveTo(0, 1500); g.quadraticCurveTo(540, 1340, W, 1500); g.lineTo(W, H); g.lineTo(0, H); g.fill();
    for (var i = 0; i < 16; i++) { var x = rnd(i + 60) * W, y = (rnd(i + 70) * 2100 + t * (26 + 30 * rnd(i))) % 2060 - 70; g.save(); g.translate(x, y); g.rotate(t * (.5 + rnd(i)) + i); g.globalAlpha = .75; var q = 12 + rnd(i + 2) * 12; poly(g, [[-q, q * .8], [q, q * .8], [0, -q]], ['#fff', GOLD, '#ffb3ae', '#7bdc82'][i % 4]); g.restore(); }
  }
  /* ---------- the hands ----------
     Both are drawn in the phone's own units, so they keep their size next to it.
     The left one holds it: palm and first finger behind, thumb and three fingers
     in front. The right one taps; its finger tip is at 0,0. */
  var SK = K.SKIN, MID = '#a03a10', LIT = '#da7136', EDGE = '#2a0d05', HL = 3.7;
  function trace(g, p) { g.beginPath(); K.curve(g, p, true); }
  /* skin with a shaded side: dx,dy is how far the light part is moved off the shade */
  function skin(g, p, dx, dy, more) {
    trace(g, p); g.fillStyle = MID; g.fill(); g.save(); trace(g, p); g.clip(); g.save(); g.translate(dx, dy); trace(g, p); g.fillStyle = SK; g.fill(); g.restore(); if (more) more(); g.restore();
    trace(g, p); g.lineWidth = HL; g.strokeStyle = EDGE; g.lineJoin = 'round'; g.stroke();
  }
  function crease(g, p, w, c) { K.line(g, p, w || 2.2, c || MID); }
  function glow(g, x, y, rx, ry, a, o) { g.save(); g.globalAlpha *= o || .6; g.fillStyle = LIT; g.beginPath(); g.ellipse(x, y, rx, ry, a, 0, TAU); g.fill(); g.restore(); }
  function nail(g, x, y, a, k) {
    var p = [[-11, -9], [0, -14], [11, -9], [12, 6], [7, 14], [0, 16], [-7, 14], [-12, 6]]; g.save(); g.translate(x, y); g.rotate(a); g.scale(k, k); trace(g, p); g.fillStyle = '#f0ad88'; g.fill(); g.save(); g.clip(); g.fillStyle = '#fce6d8'; g.beginPath(); g.moveTo(-16, -20); g.lineTo(16, -20); g.lineTo(13, -5); g.quadraticCurveTo(0, -11, -13, -5); g.fill(); g.restore();
    trace(g, p); g.lineWidth = 2; g.strokeStyle = '#7c2a0a'; g.stroke(); K.line(g, [[-6, -2], [-7, 3], [-5, 9]], 2.2, 'rgba(255,255,255,.8)'); g.restore();
  }
  /* cotton sleeve with a woven border; the wrist comes out at 0,0, the arm runs down */
  function sleeve(g, w, a, part) {
    g.save(); g.rotate(a); var h = w / 2;
    if (part === 'in') { g.beginPath(); g.ellipse(0, 0, h, w * .12, 0, 0, TAU); g.fillStyle = '#a9a1bf'; g.fill(); g.lineWidth = HL; g.strokeStyle = EDGE; g.stroke(); g.restore(); return; }
    var p = [[-h, 0, 1], [-h * .55, w * .1], [0, w * .125], [h * .55, w * .1], [h, 0, 1], [h * 1.12, w * .6], [h * 1.35, w * 1.6], [h * 1.9, w * 4, 1], [-h * 1.9, w * 4, 1], [-h * 1.35, w * 1.6], [-h * 1.12, w * .6]];
    trace(g, p); g.fillStyle = K.CLOTH; g.fill(); g.save(); g.clip(); g.fillStyle = K.SHADE; trace(g, [[h * 1.1, -20], [h * .52, w * .1], [h * .5, w * .7], [h * .7, w * 1.6], [h * 1.1, w * 4], [h * 2.4, w * 4], [h * 1.7, w]]); g.fill();
    function band(y, lw, c) { K.line(g, [[-h * 1.2, y - w * .05], [-h * .55, y + w * .085], [0, y + w * .11], [h * .55, y + w * .085], [h * 1.2, y - w * .05]], lw, c); }
    band(w * .2, w * .15, GREEN); band(w * .115, 3, GOLD); band(w * .285, 3, GOLD);
    for (var i = -4; i <= 4; i++) { var x = i * w * .118, y = w * .31 - Math.pow(x / h, 2) * w * .1, q = w * .034; poly(g, [[x - q, y], [x, y - q * 1.3], [x + q, y], [x, y + q * 1.3]], '#fff'); }
    K.fold(g, [-h * .8, w * .55], [-h * .2, w * .75], [h * .4, w * .72], 3, '#a49dba'); K.fold(g, [h * .9, w * .62], [h * .3, w * .95], [-h * .4, w * 1.05], 3, '#a49dba'); g.restore();
    trace(g, p); g.lineWidth = HL; g.strokeStyle = EDGE; g.stroke(); g.restore();
  }
  function holdBack(g) {
    g.save(); g.translate(-55, 1106); sleeve(g, 232, .3, 'in'); g.restore();
    skin(g, [[-30, 790], [196, 790], [230, 872], [224, 934], [178, 978], [116, 1016], [76, 1080], [40, 1110], [-20, 1000]], -10, -12, function () { g.fillStyle = 'rgba(60,15,0,.38)'; g.fillRect(-40, 780, 300, 98); });
    skin(g, [[380, 318], [414, 306], [446, 312], [464, 334], [458, 362], [434, 384], [404, 400], [380, 410]], 7, -7, function () { g.fillStyle = 'rgba(60,15,0,.38)'; g.fillRect(380, 290, 34, 130); });
  }
  function holdFront(g) {
    /* what the hand shades on the glass */
    g.save(); rr(g, 0, 0, SW, SH, 46); g.clip(); g.fillStyle = 'rgba(20,0,0,.2)'; g.filter = 'blur(' + 9 * g.getTransform().a + 'px)'; g.translate(14, 12); trace(g, THUMB); g.fill(); g.restore();
    [[0, 0, 1], [-1, 111, .97], [-3, 218, .84]].forEach(function (q) {
      g.save(); g.translate(414 + q[0], 448 + q[1]); g.scale(q[2], q[2]);
      var p = [[-10, 4], [18, 2], [42, 20], [50, 44], [38, 70], [12, 96], [-16, 108], [-36, 96], [-35, 72], [-20, 42]];
      skin(g, p, 8, -7, function () { glow(g, 20, 34, 13, 20, .35, .5); }); crease(g, [[2, 22], [14, 30], [19, 42]]); crease(g, [[-14, 68], [-4, 74], [2, 84]]); g.restore();
    });
    skin(g, THUMB, 12, -5, function () {
      glow(g, -7, 658, 12, 34, .75, .55); g.globalAlpha = .4; g.fillStyle = MID; trace(g, [[-11, 770], [-39, 814], [-51, 884], [-35, 954], [-9, 1014], [25, 1094], [85, 1094], [65, 954], [35, 864]]); g.fill(); g.globalAlpha = 1;
    });
    crease(g, [[-55, 688], [-39, 694], [-29, 710]], 2.6); crease(g, [[-65, 702], [-49, 706], [-39, 720]], 2.2); K.fold(g, [-19, 770], [-45, 796], [-61, 842], 3, MID); K.fold(g, [-93, 1014], [-45, 1038], [25, 1030], 2.5, MID);
    nail(g, 10, 639, .62, 1.05);
    g.save(); g.translate(-55, 1106); sleeve(g, 232, .3); g.restore();
  }
  var THUMB = [[19, 610], [36, 626], [37, 652], [23, 688], [1, 730], [-15, 766], [1, 810], [25, 860], [43, 916], [53, 974], [57, 1034], [45, 1154], [-165, 1114], [-131, 1034], [-113, 974], [-121, 914], [-127, 844], [-121, 778], [-101, 722], [-63, 670], [-23, 626], [-1, 609]];
  /* press 0..1 bends the finger, th turns the thumb, sl lets the sleeve follow late */
  function hand(g, o) {
    var pr = o.press || 0, th = o.th || 0, M = 1.62;
    function P(a, f) { return a.map(function (p) { var q = f ? f(p) : p; return [(q[0] - 269) * M, (q[1] - 337) * M, q[2]]; }); }
    function bend(p) { var w = cl(1 - ((p[0] - 269) * .36 + (p[1] - 337) * .93) / 128); return [p[0] + pr * (3 * w + 5 * Math.sin(w * Math.PI)), p[1] + pr * (9 * w - 2 * Math.sin(w * Math.PI)), p[2]]; }
    function thumb(p) { var c = [312, 575], n = Math.sin(th), k = Math.cos(th), x = p[0] - c[0], y = p[1] - c[1]; return [c[0] + x * k - y * n, c[1] + x * n + y * k, p[2]]; }
    var fin = P([[303, 492], [292, 456], [277, 414], [263, 376], [256, 352], [259, 340], [269, 336], [281, 341], [291, 357], [306, 394], [319, 428], [324, 440, 1]], bend);
    var back = P([[333, 424], [349, 417], [365, 422], [374, 439, 1], [383, 430], [398, 427], [412, 435], [419, 451, 1], [430, 441], [446, 444], [460, 459], [470, 488], [478, 522], [480, 556], [472, 590], [461, 624], [457, 690, 1], [345, 690, 1], [340, 636], [326, 604]]);
    var tb = P([[304, 588], [285, 562], [274, 532], [267, 504], [267, 487], [276, 477], [290, 478], [299, 488]], thumb), all = fin.concat(back, tb);
    g.save(); g.lineJoin = g.lineCap = 'round';
    var wx = (401 - 269) * M, wy = (668 - 337) * M;
    if (o.flat) { trace(g, all); g.fill(); g.translate(wx, wy); g.rotate(-.07); poly(g, [[-115, 0], [115, 0], [220, 900], [-220, 900]], g.fillStyle); g.restore(); return; }
    g.save(); g.translate(wx, wy); g.rotate(o.sl || 0); sleeve(g, 236, -.07, 'in'); g.restore();
    skin(g, all, -10, -5, function () {
      g.globalAlpha = .42; g.fillStyle = MID; trace(g, P([[490, 540], [452, 566], [420, 600], [402, 640], [398, 700], [500, 700]])); g.fill(); g.globalAlpha = 1;
      glow(g, (347 - 269) * M, (431 - 337) * M, 15, 8, .1); glow(g, (396 - 269) * M, (441 - 337) * M, 14, 8, .15); glow(g, (443 - 269) * M, (456 - 337) * M, 12, 8, .4);
      g.save(); g.globalAlpha = .5; g.fillStyle = LIT; trace(g, P([[264, 356], [270, 360], [284, 398], [297, 434], [292, 436], [278, 402]], bend)); g.fill(); g.restore();
      K.fold(g, P([[366, 500]])[0], P([[378, 545]])[0], P([[384, 596]])[0], 3, MID); K.fold(g, P([[408, 505]])[0], P([[414, 548]])[0], P([[410, 594]])[0], 3, MID); K.fold(g, P([[322, 505]])[0], P([[340, 548]])[0], P([[360, 590]])[0], 3, MID);
    });
    /* between the folded fingers, and where the thumb meets the hand */
    [[[324, 440], [337, 464], [348, 490]], [[374, 439], [383, 463], [390, 488]], [[419, 451], [427, 471], [432, 492]]].forEach(function (l) { crease(g, P(l), 3.4, EDGE); });
    crease(g, P([[300, 489], [306, 516], [317, 546]]), 3.4, EDGE);
    [[[284, 412], [293, 412], [301, 405]], [[287, 420], [296, 420], [304, 413]], [[270, 376], [277, 376], [284, 370]]].forEach(function (l) { crease(g, P(l, bend), 2.4); }); crease(g, P([[276, 512], [283, 514], [290, 509]], thumb), 2.4);
    var n = P([[270, 351]], bend)[0]; nail(g, n[0], n[1], -.37 + .12 * pr, 1.02); n = P([[275, 490]], thumb)[0]; nail(g, n[0], n[1], -.1 + th, .72);
    g.save(); g.translate(wx, wy); g.rotate(o.sl || 0); sleeve(g, 236, -.07); g.restore(); g.restore();
  }
  /* where the tapping hand is, from the middle of the button: in on a curve, waits, draws back, taps, leaves */
  function handAt(t) {
    var a = T.tap; return flow(t, [[a - 1.35, { x: 420, y: 720, r: .34, press: 0, th: .12, up: 1 }], [a - .68, { x: 72, y: 62, r: -.02, th: 0, up: .8 }], [a - .42, { x: 64, y: 48, r: -.04, up: .75 }], [a - .16, { x: 72, y: 66, r: 0, th: .07, up: 1 }], [a, { x: 46, y: 6, r: -.05, press: 1, th: -.06, up: 0 }], [a + .12, {}],
      [a + .42, { x: 74, y: 58, r: -.01, press: 0, th: .06, up: .85 }], [a + .7, { x: 100, y: 116, r: .03, th: 0, up: .9 }], [a + 1.35, { x: 470, y: 800, r: .36, up: 1 }]]);
  }
  function phone(g, t) {
    redStage(g, t); if (t > T.claim) confetti(g, t, T.claim + .4, 90, 77, 1000);
    /* full screen, back to the phone in the hand, in on the button for the tap, back out to see the win arrive */
    var a0 = T.tap, k = flow(t, [[T.burst, { z: 2.86, cx: 195, cy: 432, x: 540, y: 940, r: 0 }], [T.zoom - .15, { z: 3.02 }], [T.zoom + .95, { z: 1.4, cx: 195, cy: 440, x: 540, y: 930, r: -.025 }], [T.zoom + 1.2, { z: 1.38 }], [a0 - .12, { z: 2.5, cx: 205, cy: 592, x: 540, y: 960, r: 0 }], [a0 + .22, { z: 2.56 }],
      [a0 + 1.05, { z: 1.4, cx: 195, cy: 422, x: 540, y: 990, r: .012 }], [14.2, { z: 1.52, cy: 450, y: 1000, r: 0 }], [T.end + .1, { y: 3000, r: .16 }]]);
    /* the glass shakes when the ball lands on it */
    var jt = t - T.burst; if (jt < .5) { var ja = 20 * Math.exp(-9 * jt); k.x += Math.sin(jt * 88) * ja; k.y += Math.cos(jt * 71) * ja; k.z *= 1 + .05 * Math.exp(-10 * jt); }
    var a = Math.max(0, spring(t - 12.85, 12, 8)) * (1 - E.i(u(t, 14.2, 14.4))), far = cl((2.2 - k.z) / .8);
    /* it gives a little under the finger */
    var hit = t > a0 - .02 ? Math.sin(cl((t - a0 + .02) / .3) * Math.PI) : 0, fl = Math.sin(t * 2) * 5 * far * (t > T.zoom ? 1 : 0);
    g.save(); g.translate(k.x, k.y + fl + hit * 7); g.rotate(k.r + Math.sin(t * 1.4) * .006 * far + hit * .006); g.scale(k.z, k.z); g.translate(-k.cx, -k.cy);
    if (t > T.zoom - .1) holdBack(g);
    g.save(); g.shadowColor = 'rgba(70,0,0,.42)'; g.shadowBlur = 44 * k.z * g.canvas.width / W; g.shadowOffsetY = 20 * k.z * g.canvas.width / W; rr(g, -13, -13, SW + 26, SH + 26, 58); g.fillStyle = '#16181d'; g.fill(); g.restore();
    g.fillStyle = '#0a0b0d'; rr(g, SW + 11, 190, 6, 90, 3); g.fill(); rr(g, -17, 170, 6, 56, 3); g.fill(); rr(g, -17, 240, 6, 56, 3); g.fill();
    rr(g, -11, -11, SW + 22, SH + 22, 56); g.lineWidth = 2; g.strokeStyle = '#5a5f69'; g.stroke();
    g.save(); rr(g, 0, 0, SW, SH, 46); g.clip(); screen(g, t); sheen(g, u(t, T.zoom + .1, T.zoom + 1.25), 0, 0, SW, SH, .13); sheen(g, u(t, T.claim + .75, T.claim + 1.9), 0, 0, SW, SH, .3); g.restore();
    if (t > T.zoom - .1) holdFront(g);
    if (t > a0 - 1.35 && t < a0 + 1.35) {
      if (t > a0 && t < a0 + .5) for (var i = 0; i < 2; i++) { var q = cl((t - a0 - i * .09) / .4); if (q <= 0 || q >= 1) continue; g.strokeStyle = 'rgba(255,255,255,' + .95 * (1 - q) + ')'; g.lineWidth = 6 * (1 - q) + .5; g.beginPath(); g.arc(243, 604, 18 + 74 * E.o(q), 0, TAU); g.stroke(); }
      var h = handAt(t), v = handAt(t - .07), sl = cl((v.r - h.r) * .8 + (v.x - h.x) * .0009, -.14, .14);
      /* its shadow closes in as the finger comes down */
      g.save(); g.translate(195 + h.x + 6 + 26 * h.up, 602 + h.y + 8 + 34 * h.up); g.rotate(h.r); g.fillStyle = 'rgba(25,0,0,' + (.34 - .14 * h.up) + ')'; g.filter = 'blur(' + (2 + 9 * h.up) * k.z * g.canvas.width / W + 'px)'; hand(g, { flat: 1, press: h.press }); g.restore();
      g.save(); g.translate(195 + h.x, 602 + h.y - 12 * h.press); g.rotate(h.r); hand(g, { press: h.press, th: h.th, sl: sl }); g.restore();
    }
    g.restore();
    if (a > 0) { g.save(); g.translate(540, 190); g.scale(a, a); text(g, 'Paid at once', 0, 38, 112, '#fff', EN, 900, -2); g.restore(); }
  }
  /* the ball breaks on the glass: eight pieces and a ring of confetti */
  function shards(g, t) {
    var k = (t - T.burst) / .55; if (k >= 1 || k < 0) return;
    for (var i = 0; i < 9; i++) { var a = i / 9 * TAU + .3, a2 = a + TAU / 9, m = (a + a2) / 2, d = E.o(k) * 1500; g.save(); g.translate(W / 2 + Math.cos(m) * d, 900 + Math.sin(m) * d); g.rotate((i % 2 ? 1 : -1) * k * .8); g.scale(1 - k * .35, 1 - k * .35); g.beginPath(); g.moveTo(0, 0); for (var j = 0; j <= 6; j++) { var q = mix(a, a2, j / 6), e = 1500 * (j % 2 ? .93 : 1); g.lineTo(Math.cos(q) * e, Math.sin(q) * e); } g.closePath(); g.clip(); drawBall(g, 0, 0, 1260, .5 - 9.2, 1.75); g.restore(); }
  }

  /* ---------- part 3: the invitation ---------- */
  function ending(g, t) {
    var q = t - T.end; cam = key(q, [[0, { x: 0, y: -800, z: .655 }], [4.4, { x: 0, y: -790, z: .69 }, 'o']]); if (still) cam = Object.assign({}, still);
    field(g, t, true, true);
    g.save(); g.translate(W / 2, H / 2); g.scale(cam.z, cam.z); g.translate(-cam.x, -cam.y);
    [[-505, 0, GREEN, 0], [505, 0, GOLD, 1], [0, 90, RED, 2]].forEach(function (p) { var o = joyPose(t, p[3]), s = p[3] === 2 ? 1 : .9; shade(g, p[0], p[1] + 10, 210 * s * (1 - o.jump / 420)); g.save(); g.translate(p[0], p[1]); g.scale(p[3] === 0 ? -s : s, s); g.translate(0, -o.jump); shoes(g, o, o.jump); BODY.draw(g, o, p[2]); g.restore(); });
    /* the ball bounces once a beat: free flight again */
    var bk = (((t - T.burst) / .5) % 1), bb = GRAV * .25 / 2 * bk * (1 - bk) * .72, bs = .16 * Math.max(0, 1 - Math.min(bk, 1 - bk) / .07); shade(g, 270, 150, 56 - bb * .16); g.save(); g.translate(270, 154 - bb); g.scale(1 + bs * .8, 1 - bs); drawBall(g, 0, -50, 50, .5 + t, .35 + t * .4); g.restore();
    g.restore(); foreground(g, t);
    for (var i = 0; i < 26; i++) { var fy = -60 + (q * (190 + 130 * rnd(i + 4)) + rnd(i + 30) * 900) - 760, fx = (i % 2 ? 20 : 975) + rnd(i + 21) * 85 + Math.sin(q * 2 + i) * 14; if (fy > 1500 || (fy > 700 && Math.abs(fx - 540) < 430)) continue; g.save(); g.translate(fx, fy); g.rotate(q * (1 + rnd(i)) + i); g.scale(1, Math.cos(q * 4 + i)); poly(g, [[-13, 10], [13, 10], [0, -13]], [GOLD, '#fff', GREEN, '#ffb3ae'][i % 4]); g.restore(); }
    var a = spring(q - .3, 12, 8), b = spring(q - .5, 12, 8), c = spring(q - .7, 12, 8), d = E.o(u(q, 1.2, 1.7));
    if (a > 0) { g.save(); g.translate(540, 170); g.scale(a, a); g.drawImage(IMG.white, -165, -51.3, 330, 102.5); g.restore(); }
    if (b > 0) { g.save(); g.translate(540, 372); words(g, ['ልዩ', 'የገና', 'ሽልማት'], q - .5, 116); g.restore(); }
    if (c > 0) { g.save(); g.translate(540, 488); g.scale(c, c); var sk = q < 2.7 ? u(q, 1.3, 2.2) : u(q, 3, 3.9), sx = mix(-560, 560, E.s(sk)), gd = g.createLinearGradient(sx - 130, 0, sx + 130, 40); gd.addColorStop(0, '#ffe27a'); gd.addColorStop(.5, '#fffdf0'); gd.addColorStop(1, '#ffe27a'); text(g, 'Genna special rewards', 0, 0, 76, gd, EN, 900, -1.5); g.restore(); }
    /* the button itself is the app's own, under the video */
    if (d > 0) { g.save(); g.globalAlpha = d; g.translate(0, 24 * (1 - d)); rr(g, 130, 1764, 820, 70, 35); g.fillStyle = 'rgba(22,24,29,.78)'; g.fill(); text(g, 'Every ball wins. Prizes are chosen at random.', 540, 1810, 35, '#fff', EN, 600); g.restore(); }
  }

  /* a line that arrives word by word */
  function words(g, l, t, size) {
    g.font = '700 ' + size + 'px ' + AM; var sp = g.measureText(' ').width, w = l.map(function (s) { return g.measureText(s).width; }), x = -(w.reduce(function (a, b) { return a + b; }, 0) + sp * (l.length - 1)) / 2;
    l.forEach(function (s, i) { var k = spring(t - i * .11, 12, 8); if (k > 0) { g.save(); g.translate(x + w[i] / 2, (1 - Math.min(1, k)) * 40); g.scale(k, k); text(g, s, 0, 0, size, '#fff', AM, 700); g.restore(); } x += w[i] + sp; });
  }

  /* one finished frame: like a film camera, it gathers light while things move.
     Several moments inside the frame are averaged; fast parts get more of them. */
  var PASS = [[0, 4], [1.75, 10], [2.4, 6], [2.55, 18], [2.95, 5], [3.1, 14], [3.6, 6], [3.72, 18], [4.12, 12], [4.85, 4], [5.5, 8], [6.15, 18], [6.6, 10], [7.9, 2], [9.65, 8], [10.7, 7], [12.9, 3], [14.15, 9], [15.2, 5]], ACC = null, ONE = null, now = null;   /* now: numbers never blur into each other */
  function frame(g, t) {
    var n = 1, i, cut = T.burst, e = 1e-4; PASS.forEach(function (p) { if (t >= p[0] - e) n = p[1]; });
    if (!ACC) { ACC = document.createElement('canvas'); ONE = document.createElement('canvas'); ACC.width = ONE.width = g.canvas.width; ACC.height = ONE.height = g.canvas.height; ACC.g = ACC.getContext('2d', { alpha: false, colorType: 'float16' }); ONE.g = ONE.getContext('2d'); }
    now = t; for (i = 0; i < n; i++) { var q = t + ((i + .5) / n - .5) * .6 / 60; q = t < cut ? Math.min(q, cut - e) : Math.max(q, cut); draw(ONE.g, Math.max(0, q)); ACC.g.globalAlpha = 1 / (i + 1); ACC.g.drawImage(ONE, 0, 0); }
    now = null; g.setTransform(1, 0, 0, 1, 0, 0); g.globalAlpha = 1; g.drawImage(ACC, 0, 0);
  }

  function draw(g, t) {
    g.setTransform(g.canvas.width / W, 0, 0, g.canvas.height / H, 0, 0); g.globalAlpha = 1; g.clearRect(0, 0, W, H);
    if (t < T.burst) match(g, t);
    else if (t < T.end) { phone(g, t); shards(g, t); }
    if (t >= T.end) ending(g, t);
    /* the green field opens like a ball rolling in */
    if (t > T.end - .4 && t < T.end + .5) { if (t < T.end) { g.save(); g.beginPath(); g.arc(540, 1130, E.i(u(t, T.end - .4, T.end)) * 1400, 0, TAU); g.clip(); ending(g, t); g.restore(); var r = E.i(u(t, T.end - .4, T.end)) * 1400; g.beginPath(); g.arc(540, 1130, r, 0, TAU); g.lineWidth = 46; g.strokeStyle = '#fff'; g.stroke(); g.lineWidth = 26; g.strokeStyle = GREEN; g.stroke(); } }
    g.globalAlpha = 1;
  }
  /* the still picture for the app's home banner: the big hit, all three players
     in view. Only the band BAN.y to BAN.y + BAN.h is used. */
  var BAN = { y: 672, h: 612, t: 6.66 };
  function banner(g) { still = { x: 0, y: -490, z: .52 }; draw(g, BAN.t); still = null; }
  function load(base) {
    var L = { before: 'before.png', after: 'after.png', top: 'top.png', card: 'card.png', art: 'art.png', btn: 'btn.png', unit: 'unit.png', logo: 'mpesa-logo.svg', white: 'mpesa-white.svg' }, all = Object.keys(L).map(function (n) { return new Promise(function (ok, no) { var i = new Image(); i.onload = function () { IMG[n] = i; ok(); }; i.onerror = function () { no(new Error('missing ' + L[n])); }; i.src = base + L[n]; }); });
    [600, 700, 900].forEach(function (w) { var f = new FontFace('Switzer', 'url(' + base + 'switzer-' + w + '.woff2)', { weight: w }); all.push(f.load().then(function () { document.fonts.add(f); })); });
    IMG.rects = RECTS; return Promise.all(all);
  }
  return { draw: draw, frame: frame, hand: hand, banner: banner, BAN: BAN, load: load, W: W, H: H, DUR: DUR, T: T };
})();
