/* The swing, worked out by physics instead of by poses.
   Arms and stick are a double pendulum in SI units, driven by a torque at the
   shoulders; the wrists hold the stick back, then let go. Hips and shoulders
   are springs that start one after the other, and the cloth hangs behind.
   SWING(tc, c) finds by itself when to start, so that the stick is at the ball
   at tc. Its at(t) gives the skeleton for body.js. */
function SWING(tc, c) {
  var B = BODY, DT = 1 / 1200, KEEP = 4, T0 = tc - 1.6, T1 = tc + 3.4, G = 9.81;
  var l1 = .36, lc = .34, I1 = .26, m2 = .62, I2 = .025, m1 = 5, M11 = I1 + m2 * l1 * l1, M22 = I2 + m2 * lc * lc, G1 = (m1 * l1 / 2 + m2 * l1) * G, G2 = m2 * lc * G;
  var REST = .22, RR = -.3, TOP = -(c.top || 2), COCK = -(c.cock || 1.6), t0 = tc - (c.back || 1), PULL = c.pull || 36, HOLD = c.hold || 1.05;
  function mj(x) { x = x < 0 ? 0 : x > 1 ? 1 : x; return x * x * x * (10 - 15 * x + 6 * x * x); }
  /* body parts: at rest, wound up, driving, finished; how fast; how much they ring */
  var PART = c.part, names = Object.keys(PART);
  function run(t1, rel) {
    var a = REST, b = REST + RR, wa = 0, wb = 0, ti = 0, rows = [], n = 0, st = {}, hem = { x: 0, vx: 0, w: PART.hy[0], vw: 0 }; names.forEach(function (k) { st[k] = [PART[k][0], 0]; });
    for (var t = T0; t < T1; t += DT, n++) {
      var tq, tw, r = b - a, wr = wb - wa, cs = Math.cos(a - b), sn = Math.sin(a - b), I = M11 + M22;
      if (t < t1) { var k = mj((t - t0) / .58), kc = mj((t - t0 - .1) / .55); tq = I * (324 * (REST + (TOP - REST) * k - a) - 34 * wa) + G1 * Math.sin(a) + G2 * Math.sin(b); tw = M22 * (420 * (RR + (COCK - RR) * kc - r) - 38 * wr) + G2 * Math.sin(b); }
      else if (!ti) { tq = PULL * Math.min(1, (t - t1) / .07); tw = a < rel ? M22 * (900 * (COCK - r) - 45 * wr) : 1.5; }
      else { var e = t - ti, back = mj((e - HOLD) / .85), fa = c.fin[0] + (REST - c.fin[0]) * back, fr = c.fin[1] + (RR - c.fin[1]) * back, q = 95 + 60 * back; tq = I * (q * (fa - a) - 2 * .85 * Math.sqrt(q) * wa) + G1 * Math.sin(a) + G2 * Math.sin(b); tw = M22 * (q * 1.7 * (fr - r) - 2 * .55 * Math.sqrt(q * 1.7) * wr) + G2 * Math.sin(b); }
      /* wrists have an end stop */
      if (r > 1.75) tw -= M22 * (2500 * (r - 1.75) + 40 * wr); if (r < -1.9) tw -= M22 * (2500 * (r + 1.9) + 40 * wr);
      var M12 = m2 * l1 * lc * cs, h = m2 * l1 * lc * sn, x = tq - tw - h * wb * wb - G1 * Math.sin(a), y = tw + h * wa * wa - G2 * Math.sin(b), det = M11 * M22 - M12 * M12;
      wa += (x * M22 - y * M12) / det * DT; wb += (y * M11 - x * M12) / det * DT; var b0 = b; a += wa * DT; b += wb * DT;
      /* the hit: the ball takes part of the speed */
      if (!ti && t > t1 && b0 < 0 && b >= 0) { ti = t; wb *= .74; wa *= .9; }
      var hipAcc = 0;
      names.forEach(function (k) {
        var p = PART[k], lead = p[6] || 0, go = t < t0 + (p[7] || 0) ? p[0] : t < t1 - lead ? p[1] : !ti || t < ti + .03 ? p[2] : t < ti + HOLD ? p[3] : p[0], down = t >= t1 - lead && (!ti || t < ti + HOLD), w = down ? p[4] : p[4] * .5, z = p[5], s = st[k], ac = w * w * (go - s[0]) - 2 * z * w * s[1];
        s[1] += ac * DT; s[0] += s[1] * DT; if (k === 'x') hipAcc = ac;
      });
      hem.vx += (-95 * hem.x - 3.6 * hem.vx - hipAcc * .55 - st.sy[1] * 34) * DT; hem.x += hem.vx * DT; hem.vw += (130 * (st.hy[0] - hem.w) - 5.4 * hem.vw) * DT; hem.w += hem.vw * DT;
      if (n % KEEP === 0) { var o = { a: a, b: b, hemX: Math.max(-46, Math.min(46, hem.x)), hemYaw: Math.max(-.5, Math.min(.5, hem.w - st.hy[0])) }; names.forEach(function (k) { o[k] = st[k][0]; }); rows.push(o); }
      if (ti && !rows.hit) { rows.hit = { a: a, b: b, wb: wb }; names.forEach(function (k) { rows.hit[k] = st[k][0]; }); }
    }
    rows.ti = ti; return rows;
  }
  /* when to let go of the wrists, so that hands and stick arrive together */
  var best = null; for (var rel = -1.6; rel < -.1; rel += .1) { var q = run(tc - .28, rel); if (q.ti && (!best || Math.abs(q.hit.a) < Math.abs(best.e))) best = { rel: rel, e: q.hit.a, d: q.ti - tc + .28 }; }
  var R = run(tc - best.d, best.rel); for (var i = 0; i < 2; i++) { best.d += R.ti - tc; R = run(tc - best.d, best.rel); }
  /* the plane of the swing: from the chest down to the ball, tilted, and bent round the body */
  function body(k) { return { x: k.x, y: k.y, z: c.z || 0, hy: k.hy, sy: k.sy, tx: k.tx, tz: k.tz }; }
  function hub(o) { var b = B.bones(o); return B.add(B.add(b.top, b.F, 26), b.up, -18); }
  var ball = c.ball, et = B.unit(c.to), hitAt = B.add(ball, et, -58), H0 = hub(body(R.hit)), v = B.sub(hitAt, H0), ed = B.unit(v), arm = B.len(v) - 372; et = B.flat(et, ed);
  /* the hands arrive a little ahead of the stick, so aim until the end of the stick is on the ball */
  for (i = 0; i < 12; i++) { var tp = B.add(B.add(H0, dir(R.hit.a), arm * (1 - .1 * Math.pow(Math.sin(R.hit.a), 2))), dir(0), 372); v = B.add(v, B.sub(hitAt, tp), .7); ed = B.unit(v); arm = B.len(v) - 372; et = B.flat(B.unit(c.to), ed); }
  function dir(q) { var w = q < 0 ? c.bendBack : c.bendOn, k = 1 - Math.cos(Math.max(-Math.PI, Math.min(Math.PI, q))); return B.unit(B.add(B.add([ed[0] * Math.cos(q), ed[1] * Math.cos(q), ed[2] * Math.cos(q)], et, Math.sin(q)), w, k)); }
  function row(t) { var x = (t - T0) / (DT * KEEP); if (x <= 0) return R[0]; if (x >= R.length - 1) return R[R.length - 1]; var i = Math.floor(x), k = x - i, p = R[i], n = R[i + 1], o = {}; for (var j in p) o[j] = p[j] + (n[j] - p[j]) * k; return o; }
  /* m: small things on top: da, db (angles), dr (hands closer), and any body part */
  function at(t, m) {
    var k = Object.assign({}, row(t)); m = m || {}; names.forEach(function (n) { if (m[n]) k[n] += m[n]; });
    var o = body(k), a = k.a + (m.da || 0), b = k.b + (m.db || 0), s = Math.sin(a), h = hub(o); o.hemX = k.hemX + (m.hemX || 0); o.hemYaw = k.hemYaw; o.G = B.add(h, dir(a), arm * (1 - .1 * s * s) + (m.dr || 0)); o.side = c.side; o.G = B.clear(o, B.bones(o), o.G); o.S = dir(b);
    /* the forearms roll, so the hook turns over */
    var t2 = B.flat(B.sub(dir(b + .02), dir(b - .02)), o.S), ro = Math.max(-1.2, Math.min(1.2, -b * .5)), u = B.cross(o.S, t2); o.T = B.unit(B.add([t2[0] * Math.cos(ro), t2[1] * Math.cos(ro), t2[2] * Math.cos(ro)], u, Math.sin(ro)));
    o.hands = [31, -31]; o.k = k; return o;
  }
  function tip(o) { return [B.eye(B.add(B.add(o.G, o.S, 392), o.T, 60)), B.eye(B.add(o.G, o.S, 210))]; }
  return { at: at, tip: tip, ball: B.eye(ball), info: { release: best.rel, down: best.d, arm: arm, miss: R.hit.a, tipSpeed: R.hit.wb } };
}
