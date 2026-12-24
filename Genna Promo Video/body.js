/* The players' bodies in three dimensions, drawn as an illustration.
   x goes right, y goes down (0 is the ground), z comes towards us. The skeleton
   is posed in 3D, seen through a camera, and only then painted flat.
   Angles: a body turned by 0 faces us, by +90 degrees it faces right. */
var BODY = (function () {
  var K = KIDS, INK = K.INK, SKIN = K.SKIN, SKIN_D = K.SKIN_D, CLOTH = K.CLOTH, SHADE = K.SHADE, LW = 4.6, TAU = Math.PI * 2, D = 1750;
  function cl(v, a, b) { return v < a ? a : v > b ? b : v; }
  function mix(a, b, t) { return a + (b - a) * t; }
  function add(a, b, k) { k = k == null ? 1 : k; return [a[0] + b[0] * k, a[1] + b[1] * k, a[2] + b[2] * k]; }
  function sub(a, b) { return [a[0] - b[0], a[1] - b[1], a[2] - b[2]]; }
  function dot(a, b) { return a[0] * b[0] + a[1] * b[1] + a[2] * b[2]; }
  function cross(a, b) { return [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]]; }
  function len(a) { return Math.sqrt(dot(a, a)); }
  function unit(a) { var l = len(a) || 1; return [a[0] / l, a[1] / l, a[2] / l]; }
  function flat(a, n) { return unit(add(a, n, -dot(a, n))); }
  /* the camera: things nearer to us are larger and lower */
  function eye(p) { var s = D / (D - p[2]); return [p[0] * s, -400 + (p[1] + p[2] * .22 + 400) * s, s]; }
  function face(y) { return [Math.sin(y), 0, Math.cos(y)]; }
  function left(y) { return [Math.cos(y), 0, -Math.sin(y)]; }

  /* the skeleton. o: x, z, y (crouch), hy and sy (turn of hips and shoulders),
     tx, tz (where the chest leans to) */
  function bones(o) {
    var hip = [o.x || 0, -330 + (o.y || 0), o.z || 0], up = unit([o.tx || 0, -320, o.tz || 0]), top = add(hip, up, 320), l = flat(left(o.sy), up);
    return { hip: hip, up: up, top: top, F: unit(cross(up, l)), L: l, sr: add(add(top, l, -90), up, -14), sl: add(add(top, l, 90), up, -14) };
  }
  /* bodies are solid: a hand inside the chest or the head is moved out to the surface */
  function clear(o, b, H) {
    var q = -(H[1] - b.hip[1]) / 320, y = -330 - q * 320, i; for (i = 0; i < RINGS.length - 2 && RINGS[i + 1][0] < y; i++); var r = RINGS[i], n = RINGS[i + 1], k = cl((y - r[0]) / (n[0] - r[0]), 0, 1), yaw = mix(o.hy, o.sy, mix(r[3], n[3], k)), c = add(b.hip, b.up, q * 320), d = sub(H, c), l = left(yaw), f = face(yaw), w = mix(r[1], n[1], k) + 20, e = mix(r[2], n[2], k) + 34;
    if (y > -720) { var x = dot(d, l) / w, z = dot(d, f) / e, m = Math.sqrt(x * x + z * z), soft = m < 1 ? 1 : m < 1.25 ? 0 : 0; if (soft) { if (m < .05) { z = .05; m = .05; } var t = .5 * (m + Math.sqrt((m - 1) * (m - 1) + .012) + 1) / m; H = add(add(add(H, l, (t - 1) * x * w), f, (t - 1) * z * e), [0, 1, 0], 0); } }
    var hc = add(b.top, [o.side ? 34 : 0, -118, 6]), v = sub(H, hc), L = len(v), R = 150; if (L < R) H = add(hc, unit(v), R); return H;
  }
  /* bend at elbow or knee: the joint goes towards the pole */
  function bend(a, b, l1, l2, pole) {
    var v = sub(b, a), d = len(v), m = (l1 + l2) * .992; if (d > m) { l1 *= d / m; l2 *= d / m; }
    var n = unit(v), x = (d * d + l1 * l1 - l2 * l2) / (2 * d), h = Math.sqrt(Math.max(0, l1 * l1 - x * x)); return add(add(a, n, x), flat(pole, n), h);
  }

  /* ---------- the tunic: rings round the spine, from collar to hem ---------- */
  var RINGS = [[-712, 58, 44, 1], [-694, 84, 52, 1], [-662, 104, 60, 1], [-610, 101, 66, .96], [-545, 93, 68, .74], [-475, 97, 74, .4], [-405, 114, 84, .1], [-345, 133, 97, 0], [-296, 150, 110, 0]];
  function tunic(g, o, b, trim) {
    var N = 40, R = RINGS.map(function (r) {
      var q = (-330 - r[0]) / 320, low = cl((r[0] + 410) / 114, 0, 1), up = unit(mix3(b.up, [0, -1, 0], cl(1 - q * 1.6, 0, 1))), yaw = mix(o.hy, o.sy, r[3]) + (o.hemYaw || 0) * low, c = q > 0 ? add(b.hip, b.up, q * 320) : add(b.hip, [0, 1, 0], -q * 320);
      c = add(c, [(o.hemX || 0) * low * low, (o.hemY || 0) * low * low, (o.hemZ || 0) * low * low]); var l = flat(left(yaw), up); return { c: c, l: l, f: unit(cross(up, l)), w: r[1], d: r[2] };
    });
    function on(i, a, k) { var r = R[i]; k = k || 1; return add(add(r.c, r.l, r.w * Math.sin(a) * k), r.f, r.d * Math.cos(a) * k); }
    /* a point at angle a and height h (0 collar .. 8 hem), with how much it faces us */
    function at(a, h) { var i = Math.min(R.length - 2, Math.floor(h)), k = h - i, p = eye(mix3(on(i, a), on(i + 1, a), k)), r = R[k > .5 ? i + 1 : i], n = unit(add([r.l[0] * Math.sin(a) / r.w, r.l[1] * Math.sin(a) / r.w, r.l[2] * Math.sin(a) / r.w], r.f, Math.cos(a) / r.d)); return [p[0], p[1], n[2], n[0] * .74 - n[1] * .3 + n[2] * .6]; }
    var Ls = [], Rs = [], sh = [], i, j;
    R.forEach(function (r, i) {
      var lo = null, hi = null, e = null; for (j = 0; j < N; j++) { var p = at(j / N * TAU, i); if (!lo || p[0] < lo[0]) lo = p; if (!hi || p[0] > hi[0]) hi = p; }
      for (j = 0; j < N; j++) { var q = at(j / N * TAU, i); if (q[2] > 0 && q[3] < .2 && (!e || q[0] > e[0])) e = q; }
      Ls.push(lo); Rs.push(hi); sh.push(e ? [Math.max(e[0], lo[0] + 10) + Math.sin(i * 1.9) * 5, e[1]] : [lo[0] + 10, lo[1]]);
    });
    /* the hem is a whole ring: its inside shows behind the legs */
    var hem = []; for (j = 0; j < N; j++) hem.push(at(j / N * TAU, 8)); 
    var low = hem.filter(function (p) { return p[2] > -.02; }).sort(function (a, b) { return a[0] - b[0]; });
    var out = [[Ls[0][0], Ls[0][1], 1]].concat(Ls.slice(1, 8), [[Ls[8][0], Ls[8][1], 1]], low.slice(1, -1), [[Rs[8][0], Rs[8][1], 1]], Rs.slice(1, 8).reverse(), [[Rs[0][0], Rs[0][1], 1]]).map(function (p) { return p.length === 4 ? [p[0], p[1]] : p; });
    function path(a, h0, h1, n) { var p = [], ok = 1; for (var i = 0; i <= n; i++) { var q = at(a instanceof Function ? a(i / n) : a, mix(h0, h1, i / n)); if (q[2] < .12) ok = 0; p.push([q[0], q[1]]); } return ok ? p : null; }
    /* a sleeve starts at the shoulder: it never covers the neck opening */
    function outside() { var v = [], j; for (j = -8; j <= 8; j++) { var a = j / 8 * 1.5, q = at(a, .22 + 1.8 * Math.pow(Math.cos(a), 1.6)); v.push([q[0], q[1]]); } g.beginPath(); g.rect(-3000, -3000, 6000, 6000); K.curve(g, v, false); g.lineTo(Rs[0][0], Rs[0][1] - 40); g.lineTo(Ls[0][0], Ls[0][1] - 40); g.closePath(); g.clip('evenodd'); }
    return { outside: outside,
      inside: function () { K.shape(g, hem.map(function (p) { return [p[0], p[1]]; }), '#8f88a6'); },
      draw: function () {
        K.shape(g, out, CLOTH); g.save(); g.beginPath(); K.curve(g, out, true); g.clip();
        /* the side away from the sun */
        K.shape(g, Ls.map(function (p) { return [p[0] - 20, p[1]]; }).concat([[sh[8][0], sh[8][1] + 60]], sh.slice().reverse()), SHADE, 0);
        /* folds sit on the cloth, so they travel round with the body; turning pulls new ones across the chest */
        var tw = o.sy - o.hy, k = cl(Math.abs(tw) * 1.5, 0, 1), s = tw > 0 ? 1 : -1, p;
        [[.5, 3.6, -.35, 4.6], [.95, 4.3, .1, 5.2], [-.6, 4.4, -.05, 5]].forEach(function (f) { if ((p = path(function (x) { return mix(f[0], f[2], x); }, f[1], f[3], 4))) K.fold(g, p[0], p[2], p[4], 4.5 * (1 - k * .8), '#c9c3d9'); });
        if (k > .1) [[1.05, 2.5, -.5, 4.5], [1.2, 3.9, -.3, 5.8]].forEach(function (f) { if ((p = path(function (x) { return mix(f[0], f[2], x) * -s; }, f[1], f[3], 4))) K.fold(g, p[0], p[2], p[4], 9 * k, '#d3cde1'); });
        [-1, 0, 1].forEach(function (n) { var A = [at(n * .8 - .12, 5.2), at(n * .8 + .06, 6.4), at(n * .8 + .3, 8), at(n * .8 - .02, 8), at(n * .8 - .16, 6.6)]; if (A.every(function (q) { return q[2] > .2; })) K.shape(g, A.map(function (q) { return [q[0], q[1]]; }), SHADE, 0); });
        [-1, 0, 1].forEach(function (n) { if ((p = path(function (x) { return n * .75 + .1 * Math.sin(x * 3 + n); }, 6, 8, 5))) K.fold(g, p[0], p[2], p[5], 6, '#cfc9dd'); });
        var band = low.map(function (p) { return [p[0], p[1] - 8]; }); band.unshift([Ls[8][0] - 6, Ls[8][1] - 8]); band.push([Rs[8][0] + 6, Rs[8][1] - 8]); K.line(g, band, 8, trim);
        /* the neck opening */
        var v = []; for (j = -8; j <= 8; j++) { var a = j / 8 * 1.45; v.push(at(a, .05 + 1.75 * Math.pow(Math.cos(a), 1.6))); }
        g.beginPath(); K.curve(g, v.map(function (q) { return [q[0], q[1]]; }), false); g.lineTo(Rs[0][0] + 10, Rs[0][1] - 40); g.lineTo(Ls[0][0] - 10, Ls[0][1] - 40); g.closePath(); g.fillStyle = SKIN_D; g.fill();
        var run = []; v.forEach(function (q) { if (q[2] > 0) run.push([q[0], q[1]]); }); if (run.length > 2) { K.line(g, run, 9 + LW, INK); K.line(g, run, 9, trim); }
        g.restore();
        [-1.57, 1.57].forEach(function (a) { if ((p = path(a, 6.3, 8, 5))) K.line(g, p, 3.2); });
      }
    };
  }
  function mix3(a, b, t) { return [mix(a[0], b[0], t), mix(a[1], b[1], t), mix(a[2], b[2], t)]; }

  /* ---------- the Genna stick: G between the hands, S along it, T where the hook turns ---------- */
  var CURVE = (function () { var p = [], i; for (i = 0; i <= 12; i++) p.push([0, mix(-62, 268, i / 12)]); [[[0, 268], [0, 350], [20, 392], [62, 397]], [[62, 397], [80, 399], [92, 394], [106, 388]]].forEach(function (b, n) { for (i = 1; i <= (n ? 4 : 10); i++) { var t = i / (n ? 4 : 10), u = 1 - t; p.push([0, 1].map(function (c) { return u * u * u * b[0][c] + 3 * u * u * t * b[1][c] + 3 * u * t * t * b[2][c] + t * t * t * b[3][c]; })); } }); return p; })();
  function stick(g, G, S, T) {
    var P = CURVE.map(function (c) { return eye(add(add(G, S, c[1]), T, c[0])); });
    g.save(); g.lineCap = 'round';
    [[39, INK, 0, 0], [30, '#8a2a1c', 0, 0], [20, '#bd4a30', 3.2, -2.4]].forEach(function (w) { g.strokeStyle = w[1]; for (var i = 0; i < P.length - 1; i++) { var a = P[i], b = P[i + 1]; g.lineWidth = w[0] * (a[2] + b[2]) / 2; g.beginPath(); g.moveTo(a[0] + w[2], a[1] + w[3]); g.lineTo(b[0] + w[2], b[1] + w[3]); g.stroke(); } });
    /* the painted pattern faces us all the way round */
    function q(x, y) { var c = eye(add(G, S, y)), d = eye(add(G, S, y + 8)), dx = d[0] - c[0], dy = d[1] - c[1], l = Math.hypot(dx, dy) || 1; return [c[0] + dy / l * x * c[2], c[1] - dx / l * x * c[2]]; }
    g.fillStyle = '#fff'; for (var i = 0; i < 8; i++) { var y = 92 + i * 22, d = i % 2 ? -1 : 1, a = q(2 + d * 7.5, y - 10), b = q(2 + d * 7.5, y + 10), c = q(2 - d * 6.5, y); g.beginPath(); g.moveTo(a[0], a[1]); g.lineTo(b[0], b[1]); g.lineTo(c[0], c[1]); g.closePath(); g.fill(); }
    g.lineCap = 'butt'; g.strokeStyle = '#fff'; [70, 77, 263, 270].forEach(function (y) { var a = q(-10, y), b = q(14, y); g.lineWidth = 4 * a[2] || 4; g.beginPath(); g.moveTo(a[0], a[1]); g.lineTo(b[0], b[1]); g.lineWidth = 4; g.stroke(); });
    g.restore();
  }
  /* how a hand sits on the stick: which side of it we see, from the real directions of forearm and stick */
  function hold(H, E, S, way) {
    var h = eye(H), t = eye(add(H, S, 40)), dx = t[0] - h[0], dy = t[1] - h[1], a = Math.atan2(-dx, dy), v = unit([0, -.2, 1]), N = Math.abs(dot(v, S)) > .995 ? flat([0, 1, 0], S) : flat(v, S), X = cross(S, N), d = unit(sub(E, H)), w = eye(add(H, d, 58)), c = Math.cos(a), n = Math.sin(a), x = (w[0] - h[0]) / h[2], y = (w[1] - h[1]) / h[2];
    return { h: h, a: a, s: h[2], f: cl(Math.hypot(dx, dy) / (40 * h[2]), .42, 1), way: way, psi: Math.atan2(dot(d, X), dot(d, N)), wx: x * c + y * n, wy: -x * n + y * c };
  }

  /* ---------- a whole player ----------
     o adds to bones(): G, S, T (stick), hands [right, left] as places along the
     stick, or free: a 3D place for the open right hand; feet: [[x, z, lift, turn], ..] right, left;
     side: 1 for the profile head; everything the faces need */
  function draw(g, o, trim) {
    var b = bones(o), h, legs = [], arms = [];
    [-1, 1].forEach(function (s, i) {
      var f = o.feet[i], a = add(b.hip, left(o.hy), s * 56), an = [f[0], -78 - f[2], f[1]], k = bend(add(a, [0, 12, 0]), an, 124, 121, add(face(o.hy), left(o.hy), s * (o.side ? .1 : .8))); legs.push({ z: f[1], a: a, k: k, an: an, f: f, s: s });
    });
    legs.sort(function (p, q) { return p.z - q.z; }).forEach(function (l) {
      var A = eye(l.a), k = eye(l.k), n = eye(l.an); g.save(); g.translate(n[0], n[1]); g.scale(n[2], n[2]); if (o.side) K.shoeSide(g, 0, 0, l.f[3]); else K.shoeFront(g, 0, 0, 0, -l.s); g.restore();
      K.limb(g, A, k, [n[0], n[1] - 2], [112 * A[2], 90 * k[2], 63 * n[2]], { cuff: 1, shade: 1, crease: 0 });
    });
    [-1, 1].forEach(function (s, i) {
      var Sh = s < 0 ? b.sr : b.sl, free = o.free && s < 0, H = free ? o.free : add(o.G, o.S, o.hands[i]), pole = add(add([0, 1, 0], b.L, s * (free || o.free ? 1.6 : .55)), b.F, -.25), E = bend(Sh, H, 143, 139, pole), d = unit(sub(E, H));
      arms.push({ s: s, free: free, Sh: Sh, H: H, E: E, W: add(H, d, free ? 24 : 43), z: (E[2] * .4 + H[2] * .6) - mix(b.hip[2], b.top[2], cl((-330 - H[1]) / 320, 0, 1)), w: hold(H, E, o.S, s < 0 ? 1 : -1) });
    });
    arms.sort(function (p, q) { return p.z - q.z; });
    function arm(a, u, open) { var A = eye(a.Sh), e = eye(a.E), w = eye(a.W); K.limb(g, A, e, w, [82 * A[2], 75 * e[2], 62 * w[2]], { under: u, cap: 1, open: open, shade: -1, trim: trim }); }
    function grip(a) { if (Math.cos(a.w.psi) > 0) { K.fingers(g, a.w); K.palm(g, a.w); } else K.palm(g, a.w); }
    var st = add(o.G, o.S, 170), low = cl((st[1] + 560) / 200, 0, 1), back = st[2] < mix(b.top[2] - 30, b.hip[2] - 70, low), t = tunic(g, o, b, trim);
    t.inside();
    if (back) stick(g, o.G, o.S, o.T);
    arms.forEach(function (a) { if (a.z < 0) { if (!a.free) grip(a); arm(a, 1); arm(a, 0, 0); } else arm(a, 1); });
    var n0 = eye(add(b.top, b.up, 12)), n1 = eye(add(b.top, b.up, 62)); K.line(g, [[n0[0], n0[1] + 14], [n1[0] + (o.side ? 12 : 0), n1[1]]], 66 + LW * 2, INK); K.line(g, [[n0[0], n0[1] + 14], [n1[0] + (o.side ? 12 : 0), n1[1]]], 66, SKIN_D);
    t.draw();
    h = eye(add(b.top, b.up, o.side ? 56 : 38)); g.save(); g.translate(h[0] + (o.side ? -26 : 0) + (o.hdx || 0), h[1]); g.scale(h[2], h[2]); g.rotate(o.head || 0); g.translate(0, o.nodY || 0); (o.side ? K.headSide : K.headFront)(g, o); g.restore();
    if (!back) stick(g, o.G, o.S, o.T);
    arms.forEach(function (a) {
      if (a.z >= 0) { if (!a.free) grip(a); g.save(); t.outside(); arm(a, 0, .24); g.restore(); }
      if (a.free) { var q = eye(a.H), e = eye(a.E); g.save(); g.translate(q[0], q[1]); g.scale(q[2], q[2]); K.openHand(g, 0, 0, Math.atan2(q[1] - e[1], q[0] - e[0]) + 1.57, o.flip || 1); g.restore(); }
      else if (Math.cos(a.w.psi) <= 0) K.fingers(g, a.w);
    });
  }
  return { draw: draw, bones: bones, clear: clear, eye: eye, add: add, sub: sub, dot: dot, unit: unit, flat: flat, cross: cross, len: len, face: face, left: left, mix3: mix3 };
})();
