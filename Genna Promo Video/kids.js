/* The three Genna players: jointed vector figures traced from the reference
   drawing (one unit = one pixel of it, ground at y 0, y goes up as negative).
   Here are the parts: heads, hands, shoes, sleeves. body.js puts them together. */
var KIDS = (function () {
  var INK = '#0d090b', CLOTH = '#fbf8fd', SHADE = '#d9d4e6', FOLD = '#6e6a7c', SKIN = '#c5501d', SKIN_D = '#9a360e', SHOE = '#bb330f', SHOE_D = '#8a2208', LW = 4.6;
  var TAU = Math.PI * 2;
  function cl(v, a, b) { return v < a ? a : v > b ? b : v; }
  function mix(a, b, t) { return a + (b - a) * t; }

  /* smooth closed or open path through points; a point with a third value 1 is a corner */
  function curve(g, p, closed, move) {
    var n = p.length, i, k = .17;
    if (move !== false) g.moveTo(p[0][0], p[0][1]);
    for (i = 0; i < (closed ? n : n - 1); i++) {
      var a = p[(i - 1 + n) % n], b = p[i], c = p[(i + 1) % n], d = p[(i + 2) % n];
      if (!closed && i === 0) a = b; if (!closed && i === n - 2) d = c;
      var c1 = b[2] ? b : [b[0] + (c[0] - a[0]) * k, b[1] + (c[1] - a[1]) * k], c2 = c[2] ? c : [c[0] - (d[0] - b[0]) * k, c[1] - (d[1] - b[1]) * k];
      g.bezierCurveTo(c1[0], c1[1], c2[0], c2[1], c[0], c[1]);
    }
    if (closed) g.closePath();
  }
  function shape(g, p, fill, lw, ink) {
    g.beginPath(); curve(g, p, true); if (fill) { g.fillStyle = fill; g.fill(); }
    if (lw !== 0) { g.lineWidth = lw || LW; g.strokeStyle = ink || INK; g.lineJoin = 'round'; g.stroke(); }
  }
  function line(g, p, lw, ink) { g.beginPath(); curve(g, p, false); g.lineWidth = lw || 3; g.strokeStyle = ink || INK; g.lineCap = g.lineJoin = 'round'; g.stroke(); }
  /* a fold: a line that is thick in the middle and thin at both ends */
  function fold(g, a, m, b, w, c) {
    var dx = b[0] - a[0], dy = b[1] - a[1], l = Math.hypot(dx, dy) || 1, nx = -dy / l * w, ny = dx / l * w;
    g.beginPath(); g.moveTo(a[0], a[1]); g.quadraticCurveTo(m[0] + nx, m[1] + ny, b[0], b[1]); g.quadraticCurveTo(m[0] - nx, m[1] - ny, a[0], a[1]); g.fillStyle = c || FOLD; g.fill();
  }

  /* a sleeve or trouser leg around a bent centre line. w: widths at start, joint, end.
     o.open: how much of the start has no outline, so it joins the body. */
  function limb(g, a, j, b, w, o) {
    o = o || {};
    var P = [], i, N = 22, r = o.round || .34;
    function at(t) {
      if (t < 1 - r) return [mix(a[0], j[0], t), mix(a[1], j[1], t)];
      if (t > 1 + r) return [mix(j[0], b[0], t - 1), mix(j[1], b[1], t - 1)];
      var u = (t - 1 + r) / (2 * r), s = [mix(a[0], j[0], 1 - r), mix(a[1], j[1], 1 - r)], e = [mix(j[0], b[0], r), mix(j[1], b[1], r)];
      return [(1 - u) * (1 - u) * s[0] + 2 * u * (1 - u) * j[0] + u * u * e[0], (1 - u) * (1 - u) * s[1] + 2 * u * (1 - u) * j[1] + u * u * e[1]];
    }
    for (i = 0; i <= N; i++) P.push(at(i / N * 2));
    var L = [], R = [];
    for (i = 0; i <= N; i++) {
      var q = P[Math.max(0, i - 1)], n = P[Math.min(N, i + 1)], dx = n[0] - q[0], dy = n[1] - q[1], d = Math.hypot(dx, dy) || 1, t = i / N * 2;
      var ww = (t < 1 ? mix(w[0], w[1], t) : mix(w[1], w[2], t - 1)) / 2;
      if (o.cuff && t > 1.8) ww += Math.sin((t - 1.8) / .2 * Math.PI) * 3.5;
      L.push([P[i][0] - dy / d * ww, P[i][1] + dx / d * ww]); R.push([P[i][0] + dy / d * ww, P[i][1] - dx / d * ww]);
    }
    /* solid strip from step s to step e, grown by x on each side; safe at any bend */
    function strip(s, e, x, c, r0) {
      g.fillStyle = c;
      for (var i = s; i < e; i++) {
        var q = [L[i], L[i + 1], R[i + 1], R[i]].map(function (p, n) { var m = P[n === 1 || n === 2 ? i + 1 : i], d = Math.hypot(p[0] - m[0], p[1] - m[1]) || 1; return [p[0] + (p[0] - m[0]) / d * x, p[1] + (p[1] - m[1]) / d * x]; });
        g.beginPath(); q.forEach(function (p, n) { g[n ? 'lineTo' : 'moveTo'](p[0], p[1]); }); g.closePath(); g.fill(); g.lineWidth = .8; g.strokeStyle = c; g.stroke();
        if ((i > s || r0) && i < N - 3) { g.beginPath(); g.arc(P[i][0], P[i][1], Math.hypot(L[i][0] - R[i][0], L[i][1] - R[i][1]) / 2 + x, 0, TAU); g.fill(); }
      }
    }
    var mi = N / 2, H = LW / 2, fill = o.fill || CLOTH, f = Math.round((o.open || 0) * N);
    if (o.under) { strip(0, N, H, INK, 1); strip(0, N, -H, fill, 1); return; }
    strip(f, mi, H, INK); strip(0, mi, -H, fill, o.cap); 
    g.beginPath(); g.arc(P[mi][0], P[mi][1], w[1] / 2 - H, 0, TAU); g.fillStyle = fill; g.fill();
    strip(mi, N, H, INK); strip(mi, N, -H, fill, 1);
    /* shade along one side */
    if (o.shade !== 0) {
      var S = o.shade === -1 ? R : L, O2 = o.shade === -1 ? L : R;
      g.beginPath(); S.forEach(function (p, i) { var x = mix(p[0], O2[i][0], .035), y = mix(p[1], O2[i][1], .035); g[i ? 'lineTo' : 'moveTo'](x, y); });
      for (i = N; i >= 0; i--) { var k = .035 + (.17 + .07 * Math.sin(i * .55)) * Math.min(1, i / 5); g.lineTo(mix(S[i][0], O2[i][0], k), mix(S[i][1], O2[i][1], k)); }
      g.closePath(); g.fillStyle = SHADE; g.fill();
    }
    /* creases inside the bend */
    var bend = (j[0] - a[0]) * (b[1] - j[1]) - (j[1] - a[1]) * (b[0] - j[0]), I = bend > 0 ? L : R, O = bend > 0 ? R : L;
    if (o.crease !== 0) {
      fold(g, I[mi], [mix(I[mi][0], O[mi][0], .3), mix(I[mi][1], O[mi][1], .3) + 3], [mix(I[mi][0], O[mi - 2][0], .62), mix(I[mi][1], O[mi - 2][1], .62)], 4, '#c3bdd4');
      fold(g, I[mi + 2], [mix(I[mi + 2][0], O[mi + 2][0], .25), mix(I[mi + 2][1], O[mi + 2][1], .25)], [mix(I[mi + 2][0], O[mi + 4][0], .5), mix(I[mi + 2][1], O[mi + 4][1], .5)], 3, '#c3bdd4');
    }
    g.lineCap = 'butt';
    if (o.trim) { g.beginPath(); g.moveTo(mix(L[N][0], L[N - 2][0], .5), mix(L[N][1], L[N - 2][1], .5)); g.lineTo(mix(R[N][0], R[N - 2][0], .5), mix(R[N][1], R[N - 2][1], .5)); g.lineWidth = 7; g.strokeStyle = o.trim; g.stroke(); }
    line(g, [L[N], R[N]], LW);
  }

  /* ---------- a hand gripping the stick, worked out in depth ----------
     Seen along the stick, the hand is a ring: wrist, knuckles, finger joints,
     finger tips, one after the other. The angle at which the forearm meets the
     stick turns that ring, so the knuckles, creases and tips slide across and
     disappear round the edge like on a real hand.
     way: 1 right hand, -1 left hand; psi: where the forearm comes from.
     Angle 0 points at us; x on the picture is sin(angle). */
  var FING = [[-23, 14, 23], [-9, 16, 26.5], [7, 17, 27.5], [23, 16, 25]];
  function hull(p) {
    p = p.slice().sort(function (a, b) { return a[0] - b[0] || a[1] - b[1]; });
    function half(l) { var o = []; l.forEach(function (q) { while (o.length > 1) { var a = o[o.length - 2], b = o[o.length - 1]; if ((b[0] - a[0]) * (q[1] - a[1]) - (b[1] - a[1]) * (q[0] - a[0]) > 0) break; o.pop(); } o.push(q); }); o.pop(); return o; }
    return half(p).concat(half(p.slice().reverse()));
  }
  function seen(q) { return Math.cos(q) > 0; }
  /* the back of the hand, from the cuff to the knuckles. q comes from hold() in body.js */
  function palm(g, q) {
    var way = q.way, k = q.psi + way * 1.05, R = 26, near = Math.cos(q.psi) > 0, xk = seen(k) ? R * Math.sin(k) : Math.sin(k) < 0 ? -R : R, wx = q.wx, wy = q.wy / q.f, l = Math.hypot(wx, wy) || 1, ux = wx / l, uy = wy / l, m = Math.min(26, l * .5);
    if (!near) xk = R * .5 * Math.sin(q.psi);
    var p = hull([[wx - uy * 9, wy + ux * 9], [wx + uy * 9, wy - ux * 9], [ux * m - uy * 14, uy * m + ux * 14], [ux * m + uy * 14, uy * m - ux * 14], [xk * .72, -20], [xk * .72, 20]]);
    g.save(); g.translate(q.h[0], q.h[1]); g.rotate(q.a); g.scale(q.s, q.s * q.f); g.lineJoin = 'round';
    function path() { g.beginPath(); p.forEach(function (c, n) { g[n ? 'lineTo' : 'moveTo'](c[0], c[1]); }); g.closePath(); }
    path(); g.lineWidth = 16 + LW * 1.7; g.strokeStyle = INK; g.stroke(); path(); g.lineWidth = 16; g.strokeStyle = g.fillStyle = SKIN; g.stroke(); g.fill();
    if (near) {
      /* tendons, and a soft shade on the side turned away */
      FING.forEach(function (f, n) { if (n > 2) return; var y = (f[0] + FING[n + 1][0]) / 2, x = xk; line(g, [[x * .98, y], [mix(x, wx, .2), mix(y, wy, .2)], [mix(x, wx, .36), mix(y, wy, .36)]], 2.6, SKIN_D); });
      FING.forEach(function (f) { var d = xk < Math.sin(q.psi) * R ? -1 : 1; g.beginPath(); g.arc(xk * .8, f[0], 7.5, d > 0 ? -.9 : Math.PI - .9, d > 0 ? .9 : Math.PI + .9); g.lineWidth = 2.6; g.strokeStyle = SKIN_D; g.stroke(); });
    }
    g.restore();
  }
  /* the fingers round the stick */
  function fingers(g, w) {
    var way = w.way, A = w.psi + way * 1.05, B = w.psi + way * 4.1, J = w.psi + way * 2.5, th = w.psi - way * 1.25, i, lo = 2, hi = -2, tip = seen(B);
    for (i = 0; i <= 60; i++) { var q = mix(A, B, i / 60); if (!seen(q)) continue; q = Math.sin(q); lo = Math.min(lo, q); hi = Math.max(hi, q); }
    g.save(); g.translate(w.h[0], w.h[1]); g.rotate(w.a); g.scale(w.s, w.s * w.f); g.lineCap = g.lineJoin = 'round';
    /* the inside of the hand, where no finger covers it */
    g.beginPath(); g.roundRect(-23, -30, 46, 60, 15); g.fillStyle = SKIN_D; g.fill(); g.lineWidth = LW; g.strokeStyle = INK; g.stroke();
    /* the thumb lies along the stick */
    var tz = Math.cos(th); if (tz > -.35) { var x0 = 21 * Math.sin(th), x1 = 17 * Math.sin(th + way * .5), T = [[x0, -6], [mix(x0, x1, .5), 16], [x1, 36]]; line(g, T, 17 + LW * 1.6, INK); line(g, T, 17, SKIN); if (tz > .1) { g.beginPath(); g.ellipse(x1 + 1, 37, 4.6 * tz, 5.6, 0, 0, TAU); g.fillStyle = '#eda680'; g.fill(); } }
    if (hi > lo) FING.forEach(function (f) {
      var y = f[0], t = f[1], R = f[2], x0 = lo * R, x1 = hi * R; if (x1 - x0 < 13) { var m = (x0 + x1) / 2; m = m > 0 ? Math.min(m, R - 6.5) : Math.max(m, 6.5 - R); x0 = m - 6.5; x1 = m + 6.5; }
      function cap(d) { g.beginPath(); g.roundRect(x0 - d, y - t / 2 - d, x1 - x0 + 2 * d, t + 2 * d, Math.min(8 + d, (x1 - x0) / 2 + d)); }
      cap(1.9); g.fillStyle = INK; g.fill(); cap(-.9); g.fillStyle = SKIN; g.fill(); g.save(); g.clip();
      g.fillStyle = SKIN_D; g.beginPath(); g.moveTo(-R, y + t * .3); g.quadraticCurveTo(0, y + t * .14, R, y + t * .3); g.lineTo(R, y + t); g.lineTo(-R, y + t); g.fill();
      if (seen(J)) { var xj = Math.sin(J) * R, bend = Math.sin(J) * 3; line(g, [[xj, y - t * .32], [xj + bend + 1, y], [xj, y + t * .3]], 2.4, SKIN_D); g.globalAlpha = .55 * Math.cos(J); g.fillStyle = '#da7136'; g.beginPath(); g.ellipse(xj - way * 5, y - 2, 4.5, 3, 0, 0, TAU); g.fill(); g.globalAlpha = 1; }
      if (tip) { var qn = B - way * .3, cn = Math.cos(qn); if (cn > .12) { g.beginPath(); g.ellipse(Math.sin(qn) * R, y - .5, 5.4 * cn, 4.3, 0, 0, TAU); g.fillStyle = '#eda680'; g.fill(); } }
      g.restore();
    });
    g.restore();
  }
  function openHand(g, x, y, a, fl) {
    g.save(); g.translate(x, y); g.rotate(a); g.scale(fl || 1, 1);
    /* fingers up, thumb to +x */
    var p = [[-20, 26], [-25, 0], [-31, -28], [-29, -42], [-20, -40], [-15, -20], [-14, -50], [-6, -58], [0, -50], [1, -22], [7, -51], [15, -53], [18, -44], [14, -18], [22, -34], [31, -34], [31, -24], [22, -2], [20, 26]];
    shape(g, p, SKIN); line(g, [[-8, 2], [2, 6], [12, 0]], 2.6, SKIN_D); g.restore();
  }

  function shoeSide(g, x, y, a) {
    g.save(); g.translate(x, y); g.rotate(a);
    shape(g, [[-27, -14], [25, -14], [22, 24], [-22, 24]], SKIN, LW); g.fillStyle = SKIN_D; g.beginPath(); g.moveTo(-25, -12); g.lineTo(24, -12); g.lineTo(23, 2); g.quadraticCurveTo(-4, 6, -25, -4); g.fill();
    var out = [[-28, 8, 1], [-37, 34], [-40, 58], [-30, 65], [40, 67], [100, 67], [115, 60], [112, 44], [92, 33], [56, 22], [28, 6, 1], [18, 25], [0, 31], [-16, 23]];
    shape(g, out, SHOE); g.save(); g.beginPath(); curve(g, out, true); g.clip(); g.fillStyle = SHOE_D; g.beginPath(); g.moveTo(-44, 50); g.quadraticCurveTo(40, 58, 120, 50); g.lineTo(120, 72); g.lineTo(-44, 72); g.fill(); g.restore();
    line(g, [[-39, 55], [30, 60], [113, 57]], 2.4); g.restore();
  }
  function shoeFront(g, x, y, a, fl) {
    g.save(); g.translate(x, y); g.scale(fl, 1); g.rotate(a);
    shape(g, [[-21, -12], [23, -12], [22, 26], [-24, 26]], SKIN, LW); g.fillStyle = SKIN_D; g.beginPath(); g.moveTo(-20, -10); g.lineTo(22, -10); g.lineTo(21, 4); g.quadraticCurveTo(0, 0, -20, 2); g.fill();
    var out = [[-22, 12, 1], [-42, 34], [-66, 57], [-74, 72], [-70, 86], [-46, 91], [-6, 87], [14, 72], [27, 62], [29, 40], [24, 5, 1], [10, 23], [-8, 25]];
    shape(g, out, SHOE); g.save(); g.beginPath(); curve(g, out, true); g.clip(); g.fillStyle = SHOE_D; g.beginPath(); g.moveTo(-80, 78); g.quadraticCurveTo(-20, 84, 2, 68); g.quadraticCurveTo(18, 58, 34, 54); g.lineTo(34, 96); g.lineTo(-80, 100); g.fill(); g.restore();
    line(g, [[-73, 77], [-40, 81], [0, 74], [28, 56]], 2.4); g.restore();
  }

  /* ---------- faces ---------- mood 0 = set on winning, 1 = overjoyed */
  function eye(g, x, y, rx, ry, px, py, o) {
    var open = (1 - (o.blink || 0)) * (1 - (o.sq || 0) * .34);
    if (open < .15) { line(g, [[x - rx, y], [x, y + 5], [x + rx, y]], 4); return; }
    g.save(); g.translate(x, y); g.scale(1, open);
    g.beginPath(); g.ellipse(0, 0, rx, ry, 0, 0, TAU); g.fillStyle = '#fff'; g.fill(); g.save(); g.clip();
    g.beginPath(); g.ellipse(px, py, rx * .62, ry * .76, 0, 0, TAU); g.fillStyle = INK; g.fill();
    g.beginPath(); g.arc(px - rx * .22, py - ry * .36, rx * .2, 0, TAU); g.fillStyle = '#fff'; g.fill(); g.restore();
    g.beginPath(); g.ellipse(0, 0, rx, ry, 0, Math.PI * .98, TAU * 1.01); g.lineWidth = 4; g.strokeStyle = INK; g.stroke();
    g.beginPath(); g.ellipse(0, 0, rx, ry, 0, 0, Math.PI); g.lineWidth = 1.8; g.stroke(); g.restore();
  }
  function brow(g, a, b, h, w) { fold(g, a, [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2 - h * 2], b, 0, INK); g.beginPath(); g.moveTo(a[0], a[1]); g.quadraticCurveTo((a[0] + b[0]) / 2, (a[1] + b[1]) / 2 - h, b[0], b[1]); g.lineWidth = w; g.lineCap = 'round'; g.strokeStyle = INK; g.stroke(); }
  function smile(g, x, y, w, m, sk) {
    if (m < .3) { line(g, [[x - w, y + 1], [x, y - 2 + m * 14], [x + w, y + 1]], 3.4); return; }
    var h = w * 1.15 * m, p = function () { g.beginPath(); g.moveTo(x - w * (1 + m * .25), y - 5 * m); g.quadraticCurveTo(x, y + 4 * m, x + w * (1 + m * .25), y - 5 * m); g.quadraticCurveTo(x + w * .85, y + h, x, y + h); g.quadraticCurveTo(x - w * .85, y + h, x - w * (1 + m * .25), y - 5 * m); g.closePath(); };
    g.save(); if (sk) g.transform(1, sk, 0, 1, 0, -sk * x);
    p(); g.fillStyle = '#5a0f12'; g.fill(); g.save(); p(); g.clip(); g.fillStyle = '#e8615a'; g.beginPath(); g.ellipse(x, y + h * 1.05, w * .6, h * .45, 0, 0, TAU); g.fill();
    g.fillStyle = '#fff'; g.beginPath(); g.moveTo(x - w * 1.4, y - 12); g.lineTo(x + w * 1.4, y - 12); g.lineTo(x + w * 1.1, y + h * .26); g.quadraticCurveTo(x, y + h * .42, x - w * 1.1, y + h * .26); g.fill(); g.restore();
    p(); g.lineWidth = 3.4; g.strokeStyle = INK; g.lineJoin = 'round'; g.stroke(); g.restore();
  }
  /* teeth together: the moment of effort */
  function grit(g, x, y, w, k) { var h = 9 * k; g.beginPath(); g.roundRect(x - w, y - h, w * 2, h * 2, h * .8); g.fillStyle = '#fff'; g.fill(); g.save(); g.clip(); g.lineWidth = 2; g.strokeStyle = '#8d8494'; g.beginPath(); g.moveTo(x - w, y); g.lineTo(x + w, y); for (var i = -1; i <= 1; i++) { g.moveTo(x + i * w * .5, y - h); g.lineTo(x + i * w * .5, y + h); } g.stroke(); g.restore(); g.beginPath(); g.roundRect(x - w, y - h, w * 2, h * 2, h * .8); g.lineWidth = 3.2; g.strokeStyle = INK; g.stroke(); }
  function hair(g, p) { g.beginPath(); p.forEach(function (q, i) { g[i ? 'lineTo' : 'moveTo'](q[0], q[1]); }); g.closePath(); g.fillStyle = '#070405'; g.fill(); g.lineWidth = 3; g.strokeStyle = '#070405'; g.lineJoin = 'round'; g.stroke(); }
  function curls(g, pts) { g.strokeStyle = '#2b2226'; g.lineWidth = 3.2; g.lineCap = 'round'; pts.forEach(function (c) { g.beginPath(); g.arc(c[0], c[1], c[2], 3.5, 5.3); g.stroke(); }); }

  function headSide(g, o) {
    var m = o.mood || 0, ex = o.ex || 0, ey = o.ey || 0;
    var face = [[20, -150], [128, -140, 1], [132, -100], [129, -74], [121, -60], [116, -46], [121, -36], [117, -24], [111, -14], [108, 0], [95, 16], [70, 24], [42, 18], [18, 4], [2, -12], [-6, -40], [-10, -90]];
    shape(g, face, SKIN);
    g.save(); g.beginPath(); curve(g, face, true); g.clip();
    g.fillStyle = SKIN_D; g.beginPath(); g.moveTo(-8, -20); g.quadraticCurveTo(20, 8, 62, 16); g.quadraticCurveTo(88, 20, 108, 2); g.lineTo(100, 34); g.lineTo(-10, 30); g.fill();
    g.globalAlpha = .5; g.beginPath(); g.moveTo(30, -150); g.lineTo(140, -136); g.lineTo(128, -122); g.quadraticCurveTo(70, -134, 42, -112); g.lineTo(28, -80); g.lineTo(16, -80); g.fill(); g.globalAlpha = 1;
    /* the far eye, cut by the edge of the face */
    eye(g, 121, -60, 9, 15, 2 + ex * .5, ey, o);
    g.restore();
    eye(g, 83, -60, 18, 18.5, 5 + ex, ey, o);
    var u = m * 15;
    brow(g, [70, mix(-95, -100, m) - u * .5], [109, mix(-78, -101, m) - u * .4], 5 + m * 8, 6.5); brow(g, [117, mix(-79, -98, m) - u * .4], [129, mix(-84, -92, m) - u * .4], 2 + 3 * m, 4.5);
    line(g, [[97, -23], [108, -22], [116, -26]], 2.8, SKIN_D);
    if (o.grit > .3 && m < .3) grit(g, 94, -6, 13, o.grit); else if (m < .3) line(g, [[82, -4 - m * 8], [92, -8 + m * 10], [103, -5]], 3.2); else smile(g, 88, -6, 17, m, -.12);
    hair(g, HAIR.L); curls(g, [[-10, -150, 9], [18, -168, 10], [50, -176, 9], [84, -172, 9], [2, -128, 9], [34, -144, 9], [66, -152, 8], [-34, -112, 9], [-20, -84, 8], [100, -154, 8]]);
    var ear = [[-22, -66], [-16, -80], [2, -80], [10, -68], [8, -48], [0, -34], [-14, -38], [-22, -50]];
    shape(g, ear, SKIN); line(g, [[-14, -62], [-6, -72], [3, -66], [-3, -54], [1, -45]], 2.8, SKIN_D);
  }
  function headFront(g, o) {
    var m = o.mood || 0, ex = o.ex || 0, ey = o.ey || 0;
    var tr = o.trn || 0, nd = o.nod || 0; [-1, 1].forEach(function (s) { g.save(); g.translate(-tr * .45, 0); g.scale(s, 1); shape(g, [[66, -92], [84, -101], [97, -90], [97, -68], [86, -52], [68, -48]], SKIN); line(g, [[73, -62], [80, -78], [90, -84]], 3, SKIN_D); line(g, [[78, -76], [84, -66], [79, -56]], 2.8, SKIN_D); g.restore(); });
    var face = [[-69, -140], [69, -140], [70, -70], [64, -40], [48, -12], [30, 1], [0, 8], [-30, 1], [-48, -12], [-64, -40], [-70, -70]];
    shape(g, face, SKIN);
    g.save(); g.beginPath(); curve(g, face, true); g.clip(); g.fillStyle = SKIN_D;
    g.beginPath(); g.moveTo(-72, -50); g.quadraticCurveTo(-50, -6, 0, -2); g.quadraticCurveTo(50, -6, 72, -50); g.lineTo(72, 16); g.lineTo(-72, 16); g.fill();
    g.globalAlpha = .5; g.beginPath(); g.moveTo(-72, -150); g.lineTo(72, -150); g.lineTo(72, -80); g.lineTo(62, -90); g.quadraticCurveTo(60, -136, 40, -138); g.lineTo(-40, -138); g.quadraticCurveTo(-60, -136, -62, -90); g.lineTo(-72, -80); g.fill(); g.globalAlpha = 1; g.restore();
    g.save(); g.translate(tr, nd);   /* the face turns: features slide, ears go the other way */
    eye(g, -32, -76, 18.5, 17.5, ex, ey, o); eye(g, 32, -76, 18.5, 17.5, ex, ey, o);
    var u = m * 9;
    [-1, 1].forEach(function (s) { brow(g, [s * 54, mix(-107, -110, m) - u], [s * 12, mix(-93, -112, m) - u], 5 + m * 10, 7); });
    if (m < .4) { line(g, [[-5, -103], [-3, -96]], 2.4, SKIN_D); line(g, [[5, -103], [3, -96]], 2.4, SKIN_D); }
    line(g, [[-14, -44], [-6, -41], [0, -40], [6, -41], [14, -44]], 3, SKIN_D);
    if (o.grit > .3 && m < .3) grit(g, 0, -23, 17, o.grit); else smile(g, 0, mix(-24, -25, m), 18, m);
    g.restore();
    hair(g, HAIR.C); curls(g, [[-60, -160, 9], [-34, -182, 10], [0, -194, 10], [34, -184, 10], [62, -160, 9], [-46, -150, 9], [-16, -164, 9], [18, -166, 9], [46, -150, 8], [-78, -128, 8], [80, -128, 8]]);
  }

  return { shoeSide: shoeSide, shoeFront: shoeFront, headSide: headSide, headFront: headFront, openHand: openHand, palm: palm, fingers: fingers, curve: curve, shape: shape, line: line, fold: fold, limb: limb, SKIN: SKIN, SKIN_D: SKIN_D, CLOTH: CLOTH, SHADE: SHADE, INK: INK };
})();
