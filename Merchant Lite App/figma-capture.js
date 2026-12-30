/* Figma design capture: turns the rendered screen (document.body) into a
 * layer tree the "M-PESA Flow Import" plugin can rebuild as editable Figma
 * layers. Every icon and image travels with it as an asset, so nothing has to
 * be fetched inside Figma:
 *   - inline <svg> and .svg images  -> SVG text (rebuilt as vectors), colours
 *     and strokes from CSS written onto each shape;
 *   - <img>, CSS background url(), CSS masks, icon fonts -> PNG bytes at 2x.
 * Gradients, borders, radii, shadows and text stay editable.
 *
 * Usage (in the page): FigmaCapture.capture().then(({ tree, assets }) => ...)
 *   assets: { id: { kind: 'svg', text } | { kind: 'png', bytes: Uint8Array } }
 */
(function () {
  'use strict';
  var SCALE = 2;
  var assets = {}, rootRect = null, uid = 0;

  /* ---------- small helpers ---------- */
  function hashStr(s) { var h = 2166136261; for (var i = 0; i < s.length; i++) { h ^= s.charCodeAt(i); h = Math.imul(h, 16777619); } return (h >>> 0).toString(36); }
  function hashBytes(b) { var h = 2166136261; for (var i = 0; i < b.length; i += Math.max(1, b.length >> 14)) { h ^= b[i]; h = Math.imul(h, 16777619); } return (h >>> 0).toString(36) + b.length.toString(36); }
  function addSvg(text) { var id = 's' + hashStr(text); assets[id] = { kind: 'svg', text: text }; return id; }
  function addPng(bytes) { var id = 'p' + hashBytes(bytes); assets[id] = { kind: 'png', bytes: bytes }; return id; }
  function canvasBytes(c) {
    return new Promise(function (res) {
      c.toBlob(function (b) { if (!b) return res(null); b.arrayBuffer().then(function (ab) { res(new Uint8Array(ab)); }); }, 'image/png');
    });
  }
  function splitTop(s) {   /* split on commas not inside brackets */
    var out = [], depth = 0, cur = '';
    for (var i = 0; i < s.length; i++) {
      var ch = s[i];
      if (ch === '(') depth++; else if (ch === ')') depth--;
      if (ch === ',' && depth === 0) { out.push(cur.trim()); cur = ''; } else cur += ch;
    }
    if (cur.trim()) out.push(cur.trim());
    return out;
  }
  var probe = null;
  function color(str) {
    if (!str || str === 'transparent' || str === 'none') return null;
    var m = /rgba?\(\s*([\d.]+)[ ,]+([\d.]+)[ ,]+([\d.]+)(?:\s*[,/]\s*([\d.]+%?))?\s*\)/.exec(str);
    if (!m) {   /* other colour syntaxes: let the browser convert */
      if (!probe) { probe = document.createElement('canvas').getContext('2d'); }
      probe.fillStyle = '#010203'; probe.fillStyle = str;
      var v = probe.fillStyle;
      if (v === '#010203') return null;   /* not a colour */
      if (v[0] === '#') return { r: parseInt(v.slice(1, 3), 16) / 255, g: parseInt(v.slice(3, 5), 16) / 255, b: parseInt(v.slice(5, 7), 16) / 255, a: 1 };
      m = /rgba?\(\s*([\d.]+)[ ,]+([\d.]+)[ ,]+([\d.]+)(?:\s*[,/]\s*([\d.]+%?))?\s*\)/.exec(v);
      if (!m) return null;
    }
    var a = m[4] == null ? 1 : (/%$/.test(m[4]) ? parseFloat(m[4]) / 100 : parseFloat(m[4]));
    if (a === 0) return null;
    return { r: +m[1] / 255, g: +m[2] / 255, b: +m[3] / 255, a: a };
  }
  function px(v) { return parseFloat(v) || 0; }

  /* ---------- gradients ---------- */
  function linearGradient(layer, w, h) {
    var m = /^(?:repeating-)?linear-gradient\((.*)\)$/.exec(layer);
    if (!m) return null;
    var parts = splitTop(m[1]), ang = 180;
    var first = parts[0];
    if (/deg|turn|rad|^to /.test(first)) {
      parts.shift();
      if (/deg/.test(first)) ang = parseFloat(first);
      else if (/turn/.test(first)) ang = parseFloat(first) * 360;
      else if (/rad/.test(first)) ang = parseFloat(first) * 180 / Math.PI;
      else {
        var t = first.replace('to ', '');
        ang = { top: 0, right: 90, bottom: 180, left: 270, 'top right': 45, 'right top': 45, 'bottom right': 135, 'right bottom': 135, 'bottom left': 225, 'left bottom': 225, 'top left': 315, 'left top': 315 }[t] || 180;
      }
    }
    var stops = stopsOf(parts);
    if (!stops) return null;
    var rad = ang * Math.PI / 180, dx = Math.sin(rad), dy = -Math.cos(rad);
    var L = Math.abs(w * dx) + Math.abs(h * dy);
    var p0 = { x: (w / 2 - dx * L / 2) / w, y: (h / 2 - dy * L / 2) / h }, p1 = { x: (w / 2 + dx * L / 2) / w, y: (h / 2 + dy * L / 2) / h };
    return { type: 'GRADIENT_LINEAR', stops: stops, transform: gradientMatrix(p0, p1) };
  }
  function radialGradient(layer, w, h) {
    var m = /^(?:repeating-)?radial-gradient\((.*)\)$/.exec(layer);
    if (!m) return null;
    var parts = splitTop(m[1]), cx = 0.5, cy = 0.5, rx = null, ry = null;
    if (!/^(rgb|#|hsl|transparent)/.test(parts[0])) {
      var shape = parts.shift(), at = shape.split(' at '), size = at[0].trim().split(/\s+/).filter(function (t) { return !/^(circle|ellipse)$/.test(t); });
      if (at[1]) {
        var pp = at[1].trim().split(/\s+/);
        function pos(v, len) { return v === 'center' ? 0.5 : v === 'left' || v === 'top' ? 0 : v === 'right' || v === 'bottom' ? 1 : /%$/.test(v) ? parseFloat(v) / 100 : px(v) / len; }
        cx = pos(pp[0], w); cy = pos(pp[1] || 'center', h);
      }
      if (size.length && /\d/.test(size[0])) {
        rx = /%$/.test(size[0]) ? parseFloat(size[0]) / 100 : px(size[0]) / w;
        ry = size[1] ? (/%$/.test(size[1]) ? parseFloat(size[1]) / 100 : px(size[1]) / h) : rx * w / h;
      }
    }
    if (rx == null) {   /* farthest-corner */
      var fx = Math.max(cx, 1 - cx), fy = Math.max(cy, 1 - cy);
      rx = fx * Math.SQRT2; ry = fy * Math.SQRT2;
    }
    var stops = stopsOf(parts);
    if (!stops) return null;
    /* Figma: unit circle centred at (.5,.5) with radius .5 */
    return { type: 'GRADIENT_RADIAL', stops: stops, transform: [[1 / (2 * rx), 0, 0.5 - cx / (2 * rx)], [0, 1 / (2 * ry), 0.5 - cy / (2 * ry)]] };
  }
  function stopsOf(parts) {
    var stops = [];
    parts.forEach(function (p) {
      var cm = /(rgba?\([^)]*\)|#[0-9a-f]{3,8}|[a-z]+)\s*([\d.]+%)?/i.exec(p);
      if (!cm) return;
      var c = color(cm[1]) || (cm[1] === 'transparent' ? { r: 0, g: 0, b: 0, a: 0 } : null);
      if (!c && /rgba?\([^)]*,\s*0\)/.test(cm[1])) c = { r: 0, g: 0, b: 0, a: 0 };
      if (!c) { var m2 = /rgba?\(\s*([\d.]+)[ ,]+([\d.]+)[ ,]+([\d.]+)/.exec(cm[1]); if (m2) c = { r: m2[1] / 255, g: m2[2] / 255, b: m2[3] / 255, a: 0 }; }
      if (!c) return;
      stops.push({ c: c, p: cm[2] ? parseFloat(cm[2]) / 100 : null });
    });
    if (stops.length < 2) return null;
    stops.forEach(function (s, i) { if (s.p == null) s.p = i === 0 ? 0 : i === stops.length - 1 ? 1 : null; });
    for (var i = 1; i < stops.length - 1; i++) if (stops[i].p == null) {   /* even spacing for unset stops */
      var j = i; while (stops[j].p == null) j++;
      var a = stops[i - 1].p, b = stops[j].p;
      for (var k = i; k < j; k++) stops[k].p = a + (b - a) * (k - i + 1) / (j - i + 1);
    }
    return stops.map(function (s) { return { color: s.c, position: Math.max(0, Math.min(1, s.p)) }; });
  }
  /* Figma's gradientTransform maps the box onto a line from (0,.5) to (1,.5). */
  function gradientMatrix(p0, p1) {
    var vx = p1.x - p0.x, vy = p1.y - p0.y, L2 = vx * vx + vy * vy || 1;
    return [[vx / L2, vy / L2, -(p0.x * vx + p0.y * vy) / L2],
            [-vy / L2, vx / L2, 0.5 + (p0.x * vy - p0.y * vx) / L2]];
  }

  /* ---------- raster layers: url() backgrounds and masks ---------- */
  var imgCache = {};
  function loadImg(url) {
    if (imgCache[url]) return imgCache[url];
    return (imgCache[url] = new Promise(function (res) {
      var im = new Image();
      im.onload = function () { res(im); };
      im.onerror = function () { res(null); };
      im.src = url;
    }));
  }
  function urlOf(layer) { var m = /^url\(["']?(.*?)["']?\)$/.exec(layer); return m ? m[1] : null; }
  /* Where one background layer draws inside a w×h box (size, position, repeat). */
  function layerBox(im, w, h, size, pos) {
    var iw = im.naturalWidth || w, ih = im.naturalHeight || h, dw, dh;
    size = (size || 'auto').trim();
    if (size === 'cover' || size === 'contain') {
      var s = size === 'cover' ? Math.max(w / iw, h / ih) : Math.min(w / iw, h / ih);
      dw = iw * s; dh = ih * s;
    } else {
      var sp = size.split(/\s+/), sw = sp[0], sh = sp[1] || 'auto';
      dw = sw === 'auto' ? null : /%$/.test(sw) ? w * parseFloat(sw) / 100 : px(sw);
      dh = sh === 'auto' ? null : /%$/.test(sh) ? h * parseFloat(sh) / 100 : px(sh);
      if (dw == null && dh == null) { dw = iw; dh = ih; }
      else if (dw == null) dw = dh * iw / ih;
      else if (dh == null) dh = dw * ih / iw;
    }
    var pp = (pos || '0% 0%').trim().split(/\s+/);
    function at(v, free) { return /%$/.test(v) ? free * parseFloat(v) / 100 : px(v); }
    return { x: at(pp[0] || '0%', w - dw), y: at(pp[1] || '0%', h - dh), w: dw, h: dh };
  }
  function drawLayer(ctx, im, w, h, size, pos, repeat) {
    var b = layerBox(im, w, h, size, pos);
    if (b.w < 0.5 || b.h < 0.5) return;
    var rx = /repeat-x|^repeat$|^repeat repeat/.test(repeat), ry = /repeat-y|^repeat$|^repeat repeat/.test(repeat);
    var x0 = rx ? b.x - Math.ceil(b.x / b.w) * b.w : b.x, y0 = ry ? b.y - Math.ceil(b.y / b.h) * b.h : b.y;
    for (var y = y0; y < (ry ? h : y0 + 1); y += b.h)
      for (var x = x0; x < (rx ? w : x0 + 1); x += b.w)
        ctx.drawImage(im, x * SCALE, y * SCALE, b.w * SCALE, b.h * SCALE);
  }
  function rasterUrlLayer(url, w, h, size, pos, repeat, mask) {
    return loadImg(url).then(function (im) {
      if (!im) return null;
      var c = document.createElement('canvas');
      c.width = Math.max(1, Math.min(4000, Math.round(w * SCALE))); c.height = Math.max(1, Math.min(4000, Math.round(h * SCALE)));
      try { drawLayer(c.getContext('2d'), im, w, h, size, pos, repeat); if (mask && /^linear-gradient/.test(mask)) fade(c.getContext('2d'), mask, w, h); } catch (e) { return null; }
      return canvasBytes(c).then(function (b) { return b ? addPng(b) : null; });
    });
  }
  /* A conic gradient has no exact Figma twin at every angle: draw it. */
  function rasterConic(layer, w, h) {
    var m = /^conic-gradient\((.*)\)$/.exec(layer);
    if (!m) return null;
    var parts = splitTop(m[1]), from = 0, c = document.createElement('canvas');
    if (/^from |^at /.test(parts[0])) { var fm = /from ([\d.-]+)deg/.exec(parts.shift()); if (fm) from = +fm[1]; }
    var stops = [];
    parts.forEach(function (p) {
      var cm = /^(rgba?\([^)]*\)|#[0-9a-f]+|[a-z]+)\s*(.*)$/i.exec(p); if (!cm) return;
      var at = cm[2].split(/\s+/).filter(Boolean).map(function (v) { return /%$/.test(v) ? parseFloat(v) / 100 : parseFloat(v) / 360; });
      (at.length ? at : [null]).forEach(function (a) { stops.push([a, cm[1]]); });
    });
    stops.forEach(function (s, i) { if (s[0] == null) s[0] = i / Math.max(1, stops.length - 1); });
    c.width = Math.max(1, Math.min(2000, Math.round(w * SCALE))); c.height = Math.max(1, Math.min(2000, Math.round(h * SCALE)));
    var ctx = c.getContext('2d'), g = ctx.createConicGradient((from - 90) * Math.PI / 180, c.width / 2, c.height / 2);
    stops.forEach(function (s) { g.addColorStop(Math.max(0, Math.min(1, s[0])), s[1]); });
    ctx.fillStyle = g; ctx.fillRect(0, 0, c.width, c.height);
    return canvasBytes(c).then(function (b) { return b ? addPng(b) : null; });
  }
  /* mask-image: linear-gradient(...) fades a picture out: fade the pixels. */
  function fade(ctx, layer, w, h) {
    var g = linearGradient(layer, 1000, 1000 * h / w), m = /([\d.-]+)deg/.exec(layer), a = (m ? +m[1] : 180) * Math.PI / 180;
    if (!g) return;
    var dx = Math.sin(a), dy = -Math.cos(a), L = Math.abs(w * dx) + Math.abs(h * dy), S = SCALE;
    var lg = ctx.createLinearGradient((w / 2 - dx * L / 2) * S, (h / 2 - dy * L / 2) * S, (w / 2 + dx * L / 2) * S, (h / 2 + dy * L / 2) * S);
    g.stops.forEach(function (s) { lg.addColorStop(s.position, 'rgba(0,0,0,' + s.color.a + ')'); });
    ctx.globalCompositeOperation = 'destination-in'; ctx.fillStyle = lg; ctx.fillRect(0, 0, w * S, h * S);
  }
  /* A CSS mask icon: the mask shape painted in the element's background. */
  function rasterMask(url, w, h, st) {
    return loadImg(url).then(function (im) {
      if (!im) return null;
      var c = document.createElement('canvas');
      c.width = Math.max(1, Math.round(w * SCALE)); c.height = Math.max(1, Math.round(h * SCALE));
      var ctx = c.getContext('2d');
      drawLayer(ctx, im, w, h, st.webkitMaskSize || st.maskSize || 'auto', st.webkitMaskPosition || st.maskPosition || '0% 0%', st.webkitMaskRepeat || st.maskRepeat || 'repeat');
      ctx.globalCompositeOperation = 'source-in';
      ctx.fillStyle = st.backgroundColor && st.backgroundColor !== 'rgba(0, 0, 0, 0)' ? st.backgroundColor : st.color;
      ctx.fillRect(0, 0, c.width, c.height);
      return canvasBytes(c).then(function (b) { return b ? addPng(b) : null; });
    });
  }

  /* ---------- SVG: bake CSS onto every shape ---------- */
  var SVG_PROPS = ['fill', 'stroke', 'stroke-width', 'stroke-linecap', 'stroke-linejoin', 'stroke-dasharray', 'stroke-dashoffset',
    'stroke-miterlimit', 'opacity', 'fill-opacity', 'stroke-opacity', 'fill-rule', 'clip-rule', 'stop-color', 'stop-opacity',
    'font-size', 'font-weight', 'font-family', 'text-anchor', 'dominant-baseline'];
  /* Numbers an SVG attribute can hold, for a matrix. */
  function mat(m) { return 'matrix(' + [m.a, m.b, m.c, m.d, m.e, m.f].map(function (v) { return +v.toFixed(5); }).join(',') + ')'; }
  function moved(cs) { return cs.transform !== 'none' || (cs.scale || 'none') !== 'none' || (cs.rotate || 'none') !== 'none' || (cs.translate || 'none') !== 'none'; }
  /* Words inside a drawing (the wheel's labels, "ETB" on a coin) become real
     text layers, turned the same way, so no font has to survive the SVG import. */
  function svgWords(svg) {
    return [].slice.call(svg.querySelectorAll('text')).map(function (el) {
      var cs = getComputedStyle(el), chars = el.textContent.trim(), m = el.getScreenCTM(), b;
      if (!chars || cs.display === 'none' || cs.visibility === 'hidden' || !m) return null;
      try { b = el.getBBox(); } catch (e) { return null; }
      if (!b.width) return null;
      var k = Math.hypot(m.a, m.b), cx = b.x + b.width / 2, cy = b.y + b.height / 2, w = b.width * k, h = b.height * k;
      var X = m.a * cx + m.c * cy + m.e - rootRect.left, Y = m.b * cx + m.d * cy + m.f - rootRect.top;
      var st = { font: fontOf(cs), size: px(cs.fontSize) * k, color: color(cs.fill) || { r: 0, g: 0, b: 0, a: 1 }, ls: 0, u: false, s: false };
      return { t: 'T', n: chars.slice(0, 40), x: X - w / 2, y: Y - h / 2, w: w, h: h, chars: chars, runs: scripts([{ start: 0, end: chars.length, style: st }], chars), lh: h, align: 'center', multi: false, rot: Math.atan2(m.b, m.a) * 180 / Math.PI };
    }).filter(Boolean);
  }
  function svgText(svg, w, h) {
    var clone = svg.cloneNode(true);
    var src = [svg].concat([].slice.call(svg.querySelectorAll('*'))), dst = [clone].concat([].slice.call(clone.querySelectorAll('*')));
    for (var i = 0; i < src.length; i++) {
      var cs = getComputedStyle(src[i]), d = dst[i], tn0 = src[i].tagName.toLowerCase();
      if (tn0 === 'text') { d.setAttribute('data-drop', '1'); continue; }
      /* CSS transforms (a spinning disc, a swinging lid) go onto the shape itself;
         a nested <svg> becomes a plain group. */
      if (i && !src[i].closest('defs,clipPath,mask') && (moved(cs) || tn0 === 'svg')) {
        var pm = src[i].parentNode.getScreenCTM && src[i].parentNode.getScreenCTM(), em = src[i].getScreenCTM();
        if (pm && em && pm.a * pm.d - pm.b * pm.c) d.setAttribute('transform', mat(pm.inverse().multiply(em)));
      }
      if (cs.display === 'none' || cs.visibility === 'hidden') { d.setAttribute('display', 'none'); continue; }
      SVG_PROPS.forEach(function (p) {
        var v = cs.getPropertyValue(p);
        /* SVG attributes take plain numbers: "37.7px, 251.3px" → "37.7 251.3" */
        if (v && v !== 'normal' && v !== 'auto') d.setAttribute(p, /^(stroke-width|stroke-dash|stroke-miterlimit|font-size)/.test(p) ? v.replace(/px/g, '').replace(/,\s*/g, ' ') : v);
      });
      d.removeAttribute('class'); d.removeAttribute('style');
      /* A dashed circle is a progress arc: Figma repeats dashes round an
         ellipse, so draw the arc itself as a path. */
      if (d.tagName.toLowerCase() === 'circle' && d.getAttribute('stroke-dasharray') && d.getAttribute('stroke-dasharray') !== 'none') {
        var cx = +src[i].getAttribute('cx') || 0, cy = +src[i].getAttribute('cy') || 0, rr = +src[i].getAttribute('r') || 0;
        var dash = d.getAttribute('stroke-dasharray').split(/\s+/).map(Number), off = px(d.getAttribute('stroke-dashoffset')), circ = 2 * Math.PI * rr;
        if (rr > 0 && dash.length === 2 && dash[1] >= circ - 1 && !off) {
          var ang = Math.min(dash[0], circ) / rr, d2 = null;
          d.removeAttribute('stroke-dasharray'); d.removeAttribute('stroke-dashoffset');
          if (ang > 0 && ang < 2 * Math.PI - 0.001) {
            var ex = cx + rr * Math.cos(ang), ey = cy + rr * Math.sin(ang);
            d2 = d.ownerDocument.createElementNS('http://www.w3.org/2000/svg', 'path');
            d2.setAttribute('d', 'M' + (cx + rr) + ' ' + cy + ' A' + rr + ' ' + rr + ' 0 ' + (ang > Math.PI ? 1 : 0) + ' 1 ' + ex.toFixed(2) + ' ' + ey.toFixed(2));
            [].slice.call(d.attributes).forEach(function (a) { if (!/^(cx|cy|r)$/.test(a.name)) d2.setAttribute(a.name, a.value); });
            d.parentNode.replaceChild(d2, d); dst[i] = d2;
          } else if (ang <= 0) d.setAttribute('display', 'none');
        }
      }
    }
    [].slice.call(clone.querySelectorAll('[data-drop]')).forEach(function (e) { e.remove(); });
    [].slice.call(clone.querySelectorAll('svg')).reverse().forEach(function (e) {
      var g0 = clone.ownerDocument.createElementNS('http://www.w3.org/2000/svg', 'g');
      [].slice.call(e.attributes).forEach(function (a) { if (!/^(x|y|width|height|viewBox|xmlns|preserveAspectRatio)$/.test(a.name)) g0.setAttribute(a.name, a.value); });
      while (e.firstChild) g0.appendChild(e.firstChild);
      e.parentNode.replaceChild(g0, e);
    });
    if (!clone.getAttribute('viewBox')) {
      var bw = px(svg.getAttribute('width')) || w, bh = px(svg.getAttribute('height')) || h;
      clone.setAttribute('viewBox', '0 0 ' + bw + ' ' + bh);
    }
    /* A CSS rotate on the svg (rings start at 12 o'clock) goes inside it. */
    var tm = /^matrix\(([^)]+)\)/.exec(getComputedStyle(svg).transform || '');
    if (tm) {
      var mv = tm[1].split(',').map(Number), deg = Math.atan2(mv[1], mv[0]) * 180 / Math.PI;
      if (Math.abs(deg) > 0.1) {
        var vb = clone.getAttribute('viewBox').split(/[\s,]+/).map(Number), g = clone.ownerDocument.createElementNS('http://www.w3.org/2000/svg', 'g');
        g.setAttribute('transform', 'rotate(' + deg.toFixed(3) + ' ' + (vb[0] + vb[2] / 2) + ' ' + (vb[1] + vb[3] / 2) + ')');
        while (clone.firstChild) g.appendChild(clone.firstChild);
        clone.appendChild(g);
      }
    }
    clone.setAttribute('width', w); clone.setAttribute('height', h);
    clone.setAttribute('xmlns', 'http://www.w3.org/2000/svg');
    return new XMLSerializer().serializeToString(clone);
  }
  function svgFromUrl(url, w, h) {
    return fetch(url).then(function (r) { return r.ok ? r.text() : null; }).then(function (txt) {
      if (!txt || txt.indexOf('<svg') < 0) return null;
      var doc = new DOMParser().parseFromString(txt, 'image/svg+xml'), svg = doc.documentElement;
      if (!svg.getAttribute('viewBox')) {
        var bw = px(svg.getAttribute('width')), bh = px(svg.getAttribute('height'));
        if (bw && bh) svg.setAttribute('viewBox', '0 0 ' + bw + ' ' + bh);
      }
      svg.setAttribute('width', w); svg.setAttribute('height', h);
      return addSvg(new XMLSerializer().serializeToString(svg));
    }).catch(function () { return null; });
  }
  function dataSvg(url) {
    if (!/^data:image\/svg\+xml/.test(url)) return null;
    var i = url.indexOf(','), body = url.slice(i + 1);
    return /;base64/.test(url.slice(0, i)) ? atob(body) : decodeURIComponent(body);
  }
  /* <img>: SVG files stay vectors, anything else is drawn at 2x with object-fit. */
  function imgAsset(el, w, h) {
    var src = el.currentSrc || el.src;
    if (!src) return Promise.resolve(null);
    if (/\.svg(\?|#|$)/i.test(src) || /^data:image\/svg/.test(src)) {
      var inline = dataSvg(src);
      if (inline) return Promise.resolve(addSvgSized(inline, w, h));
      return svgFromUrl(src, w, h).then(function (id) { return id ? { svg: id } : null; });
    }
    return (el.complete && el.naturalWidth ? Promise.resolve(el) : loadImg(src)).then(function (im) {
      if (!im || !im.naturalWidth) return null;
      var st = getComputedStyle(el), fit = st.objectFit, c = document.createElement('canvas');
      c.width = Math.max(1, Math.round(w * SCALE)); c.height = Math.max(1, Math.round(h * SCALE));
      var iw = im.naturalWidth, ih = im.naturalHeight, dw = w, dh = h;
      if (fit === 'cover' || fit === 'contain') {
        var s = fit === 'cover' ? Math.max(w / iw, h / ih) : Math.min(w / iw, h / ih); dw = iw * s; dh = ih * s;
      } else if (fit === 'none') { dw = iw; dh = ih; }
      var pp = (st.objectPosition || '50% 50%').split(/\s+/);
      var x = /%$/.test(pp[0]) ? (w - dw) * parseFloat(pp[0]) / 100 : px(pp[0]), y = /%$/.test(pp[1]) ? (h - dh) * parseFloat(pp[1]) / 100 : px(pp[1]);
      try { c.getContext('2d').drawImage(im, x * SCALE, y * SCALE, dw * SCALE, dh * SCALE); } catch (e) { return null; }
      return canvasBytes(c).then(function (b) { return b ? { png: addPng(b) } : null; });
    });
  }
  function addSvgSized(text, w, h) {
    var doc = new DOMParser().parseFromString(text, 'image/svg+xml'), svg = doc.documentElement;
    if (!svg.getAttribute('viewBox')) { var bw = px(svg.getAttribute('width')) || w, bh = px(svg.getAttribute('height')) || h; svg.setAttribute('viewBox', '0 0 ' + bw + ' ' + bh); }
    svg.setAttribute('width', w); svg.setAttribute('height', h);
    return { svg: addSvg(new XMLSerializer().serializeToString(svg)) };
  }

  /* ---------- box styles ---------- */
  function radii(st, w, h) {
    function r(v) { var a = v.split(/\s+/)[0]; return /%$/.test(a) ? Math.min(w, h) * parseFloat(a) / 100 : px(a); }
    var lim = Math.min(w, h) / 2;
    return [r(st.borderTopLeftRadius), r(st.borderTopRightRadius), r(st.borderBottomRightRadius), r(st.borderBottomLeftRadius)].map(function (v) { return Math.min(v, lim); });
  }
  function shadows(st) {
    if (!st.boxShadow || st.boxShadow === 'none') return [];
    return splitTop(st.boxShadow).map(function (s) {
      var inset = /inset/.test(s), cm = /(rgba?\([^)]*\)|#[0-9a-f]+)/i.exec(s), c = cm && color(cm[1]);
      if (!c) return null;
      var n = s.replace(cm[1], '').replace('inset', '').trim().split(/\s+/).map(px);
      return { type: inset ? 'INNER_SHADOW' : 'DROP_SHADOW', color: c, x: n[0] || 0, y: n[1] || 0, blur: n[2] || 0, spread: n[3] || 0 };
    }).filter(Boolean);
  }
  function strokes(st) {
    var w = ['Top', 'Right', 'Bottom', 'Left'].map(function (s) { return st['border' + s + 'Style'] === 'none' ? 0 : px(st['border' + s + 'Width']); });
    if (!w.some(Boolean)) return null;
    var side = ['Top', 'Right', 'Bottom', 'Left'][w.findIndex(Boolean)];
    var c = color(st['border' + side + 'Color']);
    return c ? { color: c, w: w, dash: st['border' + side + 'Style'] === 'dashed' } : null;
  }

  /* ---------- canvas -> vectors ----------
     A canvas made while record() is on remembers what was drawn since it was
     last cleared, so the Genna stick and ball reach Figma as shapes. */
  function record(win) {
    var P = win.HTMLCanvasElement.prototype, native = P.getContext;
    if (P.__rec) return; P.__rec = 1;
    P.getContext = function (kind) {
      var ctx = native.apply(this, arguments);
      if (kind !== '2d' || !ctx) return ctx;
      if (this.__ctx) return this.__ctx;
      var cv = this, log = [], last = null;
      cv.__log = function () { return log; };
      return (cv.__ctx = new win.Proxy(ctx, {
        get: function (t, k) {
          var v = t[k];
          if (typeof v !== 'function') return v;
          return function () {
            var a = [].slice.call(arguments);
            if (k === 'setTransform') last = a;
            if (k === 'clearRect') log = last ? [['setTransform', last]] : []; else log.push([k, a]);
            return v.apply(t, a);
          };
        },
        set: function (t, k, v) { log.push(['=', k, v]); t[k] = v; return true; }
      }));
    };
  }
  function canvasSvg(cv, w, h) {
    if (!cv.__log || !cv.__log().length) return null;
    var S = { m: new DOMMatrix(), clip: '', fillStyle: '#000', strokeStyle: '#000', lineWidth: 1, lineCap: 'butt', lineJoin: 'miter', globalAlpha: 1 }, stack = [], d = '', pt = null, out = '', defs = '', nc = 0, bad = false;
    function n(v) { return +(+v).toFixed(2); }
    function paint(prop, v) {
      var c = color(v); if (!c) return prop + '="none"';
      var a = c.a * S.globalAlpha;
      return prop + '="#' + [c.r, c.g, c.b].map(function (x) { return ('0' + Math.round(x * 255).toString(16)).slice(-2); }).join('') + '"' + (a < 1 ? ' ' + prop + '-opacity="' + a.toFixed(3) + '"' : '');
    }
    function add(path, attrs) {
      if (!path) return;
      var e = '<path d="' + path + '" transform="' + mat(S.m) + '" ' + attrs + '/>';
      out += S.clip ? '<g clip-path="url(#' + S.clip + ')">' + e + '</g>' : e;
    }
    function arc(x, y, rx, ry, rot, a0, a1, ccw) {
      var T = 2 * Math.PI, sw = a1 - a0, c = Math.cos(rot || 0), s = Math.sin(rot || 0);
      if (!ccw && sw >= T || ccw && -sw >= T) sw = ccw ? -T : T; else { sw = sw % T; if (!ccw && sw < 0) sw += T; if (ccw && sw > 0) sw -= T; }
      if (Math.abs(Math.abs(sw) - T) < .01) sw = sw < 0 ? -T : T;
      function p(a) { var u = Math.cos(a) * rx, v = Math.sin(a) * ry; return n(x + u * c - v * s) + ' ' + n(y + u * s + v * c); }
      d += (d && !/Z$/.test(d) ? 'L' : 'M') + p(a0);
      for (var i = 1, k = Math.ceil(Math.abs(sw) / (Math.PI / 2) - .001); i <= k; i++) d += 'A' + n(rx) + ' ' + n(ry) + ' ' + n((rot || 0) * 180 / Math.PI) + ' 0 ' + (sw > 0 ? 1 : 0) + ' ' + p(a0 + sw * i / k);
    }
    cv.__log().forEach(function (o) {
      var k = o[0], a = o[1];
      if (k === '=') { S[a] = o[2]; return; }
      if (k === 'save') stack.push(Object.assign({}, S));
      else if (k === 'restore') { if (stack.length) S = stack.pop(); }
      else if (k === 'setTransform') S.m = new DOMMatrix(a);
      else if (k === 'translate') S.m = S.m.translate(a[0], a[1]);
      else if (k === 'rotate') S.m = S.m.rotate(a[0] * 180 / Math.PI);
      else if (k === 'scale') S.m = S.m.scale(a[0], a[1]);
      else if (k === 'beginPath') d = '';
      else if (k === 'moveTo') d += 'M' + a.map(n).join(' ');
      else if (k === 'lineTo') d += (d ? 'L' : 'M') + a.map(n).join(' ');
      else if (k === 'bezierCurveTo') d += 'C' + a.map(n).join(' ');
      else if (k === 'quadraticCurveTo') d += 'Q' + a.map(n).join(' ');
      else if (k === 'closePath') d += 'Z';
      else if (k === 'arc') arc(a[0], a[1], a[2], a[2], 0, a[3], a[4], a[5]);
      else if (k === 'ellipse') arc(a[0], a[1], a[2], a[3], a[4], a[5], a[6], a[7]);
      else if (k === 'fill') add(d, paint('fill', S.fillStyle) + (a[0] === 'evenodd' ? ' fill-rule="evenodd"' : ''));
      else if (k === 'stroke') add(d, 'fill="none" ' + paint('stroke', S.strokeStyle) + ' stroke-width="' + n(S.lineWidth) + '" stroke-linecap="' + S.lineCap + '" stroke-linejoin="' + S.lineJoin + '"');
      else if (k === 'fillRect') add('M' + n(a[0]) + ' ' + n(a[1]) + 'h' + n(a[2]) + 'v' + n(a[3]) + 'h' + n(-a[2]) + 'Z', paint('fill', S.fillStyle));
      else if (k === 'clip') { var id = 'cv' + (++nc); defs += '<clipPath id="' + id + '"><path d="' + d + '" transform="' + mat(S.m) + '"/></clipPath>'; S.clip = id; }
      else bad = true;   /* drawn some other way: keep the picture */
    });
    if (bad || !out) return null;
    out = out.replace(/<\/g><g clip-path="url\(#(cv\d+)\)">/g, function (m, id, at, all) { var open = all.lastIndexOf('<g clip-path', at); return all.substr(open, 60).indexOf('#' + id + ')') > -1 ? '' : m; });
    return '<svg xmlns="http://www.w3.org/2000/svg" width="' + w + '" height="' + h + '" viewBox="0 0 ' + cv.width + ' ' + cv.height + '">' + (defs ? '<defs>' + defs + '</defs>' : '') + out + '</svg>';
  }

  /* ---------- text ---------- */
  /* Amharic is not in the app's font: give those letters a font that has them. */
  var ETH = /[\u1200-\u139f\u2d80-\u2ddf\uab00-\uab2f]/;
  function scripts(runs, chars) {
    var out = [];
    runs.forEach(function (r) {
      for (var i = r.start; i < r.end;) {
        var eth = ETH.test(chars[i]), j = i + 1;
        while (j < r.end && (ETH.test(chars[j]) === eth || !/[A-Za-z0-9]/.test(chars[j]) && !ETH.test(chars[j]) && eth && j + 1 < r.end && ETH.test(chars[j + 1]))) j++;
        out.push({ start: i, end: j, style: eth ? Object.assign({}, r.style, { font: Object.assign({}, r.style.font, { family: 'Noto Sans Ethiopic' }) }) : r.style });
        i = j;
      }
    });
    return out;
  }
  var INLINE = /^(inline|contents)$/;
  function isIconFont(st, text) { return /tabler|icon|material|fontawesome|lucide/i.test(st.fontFamily) || /[-]/.test(text); }
  function collapse(t, st) {
    if (/^pre/.test(st.whiteSpace)) return t;
    return t.replace(/[\t\n\r ]+/g, ' ');
  }
  function transform(t, st) {
    var tt = st.textTransform;
    if (tt === 'uppercase') return t.toUpperCase();
    if (tt === 'lowercase') return t.toLowerCase();
    if (tt === 'capitalize') return t.replace(/\b\w/g, function (c) { return c.toUpperCase(); });
    return t;
  }
  function fontOf(st) {
    return { family: st.fontFamily.split(',')[0].replace(/["']/g, '').trim(), weight: parseInt(st.fontWeight, 10) || 400, italic: st.fontStyle === 'italic' };
  }
  function segStyle(st) {
    var c = color(st.color) || { r: 0, g: 0, b: 0, a: 1 };
    return { font: fontOf(st), size: px(st.fontSize), color: c, ls: st.letterSpacing === 'normal' ? 0 : px(st.letterSpacing), u: /underline/.test(st.textDecorationLine), s: /line-through/.test(st.textDecorationLine) };
  }
  /* An element whose content is text plus inline elements becomes one TEXT layer with styled runs. */
  function inlineOnly(el) {
    for (var n = el.firstChild; n; n = n.nextSibling) {
      if (n.nodeType !== 1) continue;
      var st = getComputedStyle(n);
      if (st.display === 'none') continue;
      if (!INLINE.test(st.display) || /^(svg|img|input|textarea|select|button|canvas|br)$/i.test(n.tagName) && n.tagName !== 'BR') return false;
      if (hasBox(st)) return false;
      if (!inlineOnly(n)) return false;
    }
    return true;
  }
  function segments(el, out) {
    for (var n = el.firstChild; n; n = n.nextSibling) {
      if (n.nodeType === 3) {
        var st = getComputedStyle(n.parentElement), t = transform(collapse(n.nodeValue, st), st);
        /* map each output character back to its source offset (for line breaks) */
        var map = null;
        if (!/^pre/.test(st.whiteSpace)) {
          map = []; var src = n.nodeValue, lastSp = false;
          for (var si = 0; si < src.length; si++) { var sp = /[\t\n\r ]/.test(src[si]); if (sp && lastSp) continue; map.push([n, si]); lastSp = sp; }
          if (map.length !== t.length) map = null;
        }
        if (t) out.push({ text: t, style: segStyle(st), map: map });
      } else if (n.nodeType === 1) {
        if (n.tagName === 'BR') { out.push({ text: '\n', style: segStyle(getComputedStyle(el)) }); continue; }
        var ist = getComputedStyle(n);
        if (ist.display === 'none') continue;
        /* inline margin/padding has no Figma equivalent: keep the gap as a thin space */
        if (px(ist.marginLeft) + px(ist.paddingLeft) >= 2 && out.length && !/\s$/.test(out[out.length - 1].text)) out.push({ text: '\u2009', style: segStyle(ist) });
        segments(n, out);
        if (px(ist.marginRight) + px(ist.paddingRight) >= 2) out.push({ text: '\u2009', style: segStyle(ist) });
      }
    }
    return out;
  }
  function textNode(el, st, box) {
    var segs = segments(el, []);
    /* collapse spaces across runs and trim the ends */
    function cut(sg, a, b) { sg.text = sg.text.slice(a, b); if (sg.map) sg.map = sg.map.slice(a, b); }
    for (var i = 1; i < segs.length; i++) if (/ $/.test(segs[i - 1].text) && /^ /.test(segs[i].text)) cut(segs[i], 1);
    if (segs.length) {
      var f0 = segs[0], lead = f0.text.length - f0.text.replace(/^ +/, '').length; cut(f0, lead);
      var fl = segs[segs.length - 1], tl = fl.text.replace(/ +$/, '').length; cut(fl, 0, tl);
    }
    segs = segs.filter(function (s) { return s.text; });
    var chars = segs.map(function (s) { return s.text; }).join('');
    if (!chars.trim()) return null;
    var range = document.createRange(); range.selectNodeContents(el);
    var rects = [].slice.call(range.getClientRects()).filter(function (r) { return r.width > 0 && r.height > 0; });
    var r = range.getBoundingClientRect();
    if (!r.width || !r.height) return null;
    var tops = []; rects.forEach(function (q) { if (!tops.some(function (t) { return Math.abs(t - q.top) < q.height / 2; })) tops.push(q.top); });
    var lines = Math.max(1, tops.length), multi = lines > 1 || /\n/.test(chars);
    var lh = st.lineHeight === 'normal' ? r.height / lines : px(st.lineHeight);
    if (!multi) lh = r.height;
    var align = st.textAlign;
    if (align === 'start' || align === '-webkit-left') align = 'left';
    if (align === 'end' || align === '-webkit-right') align = 'right';
    if (align === '-webkit-center') align = 'center';
    var x = r.left - rootRect.left, w = r.width;
    if (multi) { x = box.left - rootRect.left + px(st.paddingLeft) + px(st.borderLeftWidth); w = box.width - px(st.paddingLeft) - px(st.paddingRight) - px(st.borderLeftWidth) - px(st.borderRightWidth); }
    /* text-overflow: ellipsis — keep what fits, then … */
    if (st.textOverflow === 'ellipsis' && el.scrollWidth > el.clientWidth + 1) {
      var limit = box.right - px(st.paddingRight) - px(st.fontSize) * 0.9, cut = 0, walker = document.createTreeWalker(el, NodeFilter.SHOW_TEXT), tn, total = 0, rg = document.createRange();
      outer: while ((tn = walker.nextNode())) {
        for (var ci = 0; ci < tn.nodeValue.length; ci++) {
          rg.setStart(tn, ci); rg.setEnd(tn, ci + 1);
          var cr = rg.getBoundingClientRect();
          if (cr.width && cr.right > limit) break outer;
          total++;
        }
      }
      cut = Math.max(1, Math.min(chars.length, total));
      chars = chars.slice(0, cut).replace(/\s+$/, '') + '\u2026';
      var keep = 0;
      segs = segs.filter(function (sg) { if (keep >= cut) return false; if (keep + sg.text.length > cut) sg.text = sg.text.slice(0, cut - keep); keep += sg.text.length; return true; });
      segs[segs.length - 1].text = segs[segs.length - 1].text.replace(/\s+$/, '') + '\u2026';
      chars = segs.map(function (sg) { return sg.text; }).join('');
      w = box.width - px(st.paddingLeft) - px(st.paddingRight);
    }
    /* Keep the browser's line breaks: Figma may wrap differently (font
       fallback, hyphens), so put a newline where each rendered line starts. */
    var baked = false;
    if (multi && !/\u2026$/.test(chars) && !/^pre/.test(st.whiteSpace)) {
      var crg = document.createRange(), prevTop = null, prevBottom = null, breaks = [];
      segs.forEach(function (sg, sgi) {
        if (!sg.map) { if (/\n/.test(sg.text)) prevTop = null; return; }
        for (var k = 0; k < sg.text.length; k++) {
          if (sg.text[k] === ' ') continue;
          crg.setStart(sg.map[k][0], sg.map[k][1]); crg.setEnd(sg.map[k][0], sg.map[k][1] + 1);
          var q = crg.getBoundingClientRect();
          if (!q.height) continue;
          /* a new line sits lower at both edges; a smaller word on the same line
             (e.g. "ETB" after a big amount) has a lower top but not a lower bottom */
          if (prevTop != null && q.top > prevTop + 2 && q.bottom > prevBottom + Math.max(3, Math.min(q.height, prevBottom - prevTop) * 0.5)) breaks.push([sgi, k]);
          prevTop = q.top; prevBottom = q.bottom;
        }
      });
      for (var bi = breaks.length - 1; bi >= 0; bi--) {
        var bs = segs[breaks[bi][0]], bk = breaks[bi][1], prev = breaks[bi][0] > 0 ? segs[breaks[bi][0] - 1] : null;
        if (bk > 0 && bs.text[bk - 1] === '\n' || bk === 0 && prev && /\n$/.test(prev.text)) continue;
        if (bk > 0 && bs.text[bk - 1] === ' ') bs.text = bs.text.slice(0, bk - 1) + '\n' + bs.text.slice(bk);
        else if (bk === 0 && prev && / $/.test(prev.text)) prev.text = prev.text.slice(0, -1) + '\n';
        else bs.text = bs.text.slice(0, bk) + '\n' + bs.text.slice(bk);
      }
      baked = true;
      chars = segs.map(function (sg) { return sg.text; }).join('');
      /* mixed sizes on one line ("5,510.00 ETB") looked like two lines: it is one */
      if (!/\n/.test(chars)) {
        multi = false; baked = false; lh = r.height;
        x = r.left - rootRect.left; w = r.width;
      }
    }
    var runs = [], pos = 0;
    segs.forEach(function (s) { runs.push({ start: pos, end: pos + s.text.length, style: s.style }); pos += s.text.length; });
    return { t: 'T', n: chars.slice(0, 40), x: x, y: r.top - rootRect.top, w: Math.max(1, w), h: r.height, chars: chars, runs: scripts(runs, chars),
             lh: lh, align: align === 'justify' ? 'left' : align, multi: multi, baked: baked, o: px(st.opacity || 1) };
  }

  /* ---------- form fields as groups ----------
     In a form the title, its field and the message under it follow each other.
     They become one group with auto layout, named after its title: "Amount" holds
     AMOUNT, amountField and the message (an error, the balance, a name). */
  var LABEL = '.field-label,.tx-label', FIELD = '.field,.tx-field', MESSAGE = '.field-note,.tx-hint,.tx-bal,.tx-name,.tx-fee,.min,[id$="Info"],[id$="Note"]';
  function isShown(el) { return visible(getComputedStyle(el), el.getBoundingClientRect()); }
  /* a container's kids, with every label and what belongs to it put together */
  function fieldGroups(list) {
    var out = [], g = null;
    list.forEach(function (k) {
      if (Array.isArray(k)) {
        if (k.every(function (n) { return n.nodeType === 3 && !n.nodeValue.trim(); })) return;   /* line breaks in the HTML */
        g = null; out.push(k); return;
      }
      if (k.matches(LABEL) && isShown(k)) { out.push(g = { form: [k] }); return; }
      /* the first thing after the title is its field, whatever it looks like */
      if (g && (g.form.length === 1 || k.matches(FIELD) || k.matches(MESSAGE))) { if (isShown(k)) g.form.push(k); return; }
      g = null; out.push(k);
    });
    return out.map(function (x) { return x.form && x.form.length === 1 ? x.form[0] : x; });
  }
  function bounds(list) {
    var x = Infinity, y = Infinity, r = -Infinity, b = -Infinity;
    list.forEach(function (n) { x = Math.min(x, n.x); y = Math.min(y, n.y); r = Math.max(r, n.x + n.w); b = Math.max(b, n.y + n.h); });
    return { t: 'F', x: x, y: y, w: r - x, h: b - y, fills: [], c: list };
  }
  function crossing(list) {   /* do any two of them share a line? */
    var s = list.slice().sort(function (a, b) { return a.y - b.y; });
    return s.some(function (n, i) { return i && n.y < s[i - 1].y + s[i - 1].h - 1; });
  }
  /* parts: for each element of the group, the layers it became */
  function formGroup(els, parts) {
    var items = [];
    parts.forEach(function (list, i) {
      if (els[i].matches(MESSAGE)) list.forEach(function (n) { if (n.t === 'T' && (els[i].matches('.error') || els[i].querySelector('.error'))) n.nm = 'Invalid'; });
      if (list.length > 1 && crossing(list)) { var row = bounds(list); row.n = i ? nameOf(els[i]) : 'Title'; list = [row]; }
      items = items.concat(list);
    });
    items.sort(function (a, b) { return a.y - b.y; });
    if (items.length < 2) return items;
    var box = bounds(items), title = els[0].textContent.trim().replace(/\s+/g, ' ');
    box.n = title.charAt(0).toUpperCase() + title.slice(1);
    if (crossing(items)) return [box];
    var gaps = items.slice(1).map(function (n, i) { return n.y - items[i].y - items[i].h; }), gap = Math.max(0, Math.round(Math.min.apply(null, gaps)));
    /* auto layout has one gap for all: a bigger one is kept as space above that item */
    items = items.map(function (n, i) {
      var more = i ? Math.round(gaps[i - 1] - gap) : 0;
      return more < 2 ? n : { t: 'F', n: n.nm || n.n, x: n.x, y: n.y - more, w: n.w, h: n.h + more, fills: [], c: [n], al: { gap: 0, top: more } };
    });
    box.c = items; box.al = { gap: gap, top: 0 };
    return [box];
  }

  /* ---------- the walk ---------- */
  function hasBox(st) {
    return (color(st.backgroundColor)) || (st.backgroundImage && st.backgroundImage !== 'none') ||
      ['Top', 'Right', 'Bottom', 'Left'].some(function (s) { return st['border' + s + 'Style'] !== 'none' && px(st['border' + s + 'Width']) > 0; }) ||
      (st.boxShadow && st.boxShadow !== 'none') || ((st.webkitMaskImage || st.maskImage || 'none') !== 'none');
  }
  function visible(st, r) {
    if (st.display === 'none' || st.visibility === 'hidden' || parseFloat(st.opacity) === 0) return false;
    if (r.width < 0.5 || r.height < 0.5) return st.overflow === 'visible' && st.display !== 'none';   /* zero box, visible kids */
    return !(r.right < rootRect.left || r.left > rootRect.right || r.bottom < rootRect.top || r.top > rootRect.bottom);
  }
  function nameOf(el) {
    var c = (el.getAttribute && (el.getAttribute('aria-label') || el.id || (typeof el.className === 'string' && el.className.split(/\s+/)[0]))) || el.tagName.toLowerCase();
    return String(c).slice(0, 40);
  }

  function frameFor(el, st, r) {
    var w = r.width, h = r.height;
    var node = { t: 'F', n: nameOf(el), x: r.left - rootRect.left, y: r.top - rootRect.top, w: w, h: h, fills: [], c: [] };
    var o = parseFloat(st.opacity); if (o < 1) node.o = o;
    if (st.overflow !== 'visible' || st.overflowX !== 'visible' || st.overflowY !== 'visible') node.clip = true;
    var rr = radii(st, w, h); if (rr.some(Boolean)) node.r = rr;
    var sk = strokes(st); if (sk) node.stroke = sk;
    var fx = shadows(st); if (fx.length) node.fx = fx;
    if (/blur/.test(st.backdropFilter || st.webkitBackdropFilter || '')) node.bgBlur = px(/blur\(([\d.]+)px\)/.exec(st.backdropFilter || st.webkitBackdropFilter)[1]);
    var jobs = [];
    var bgc = color(st.backgroundColor);
    var mask = st.webkitMaskImage || st.maskImage;
    if (mask && mask !== 'none' && urlOf(splitTop(mask)[0])) {
      /* A mask icon: the coloured shape is the whole look. */
      jobs.push(rasterMask(urlOf(splitTop(mask)[0]), w, h, st).then(function (id) { if (id) node.fills = [{ type: 'IMAGE', asset: id }]; }));
      return Promise.all(jobs).then(function () { return node; });
    }
    if (bgc) node.fills.push({ type: 'SOLID', color: bgc });
    if (st.backgroundImage && st.backgroundImage !== 'none') {
      var layers = splitTop(st.backgroundImage), sizes = splitTop(st.backgroundSize), poss = splitTop(st.backgroundPosition), reps = splitTop(st.backgroundRepeat);
      var paints = new Array(layers.length);
      layers.forEach(function (layer, i) {
        var g = linearGradient(layer, w, h) || radialGradient(layer, w, h);
        if (g) { paints[i] = g; return; }
        var cg = rasterConic(layer, w, h);
        if (cg) { jobs.push(cg.then(function (id) { if (id) paints[i] = { type: 'IMAGE', asset: id }; })); return; }
        var u = urlOf(layer);
        if (u) jobs.push(rasterUrlLayer(u, w, h, sizes[i % sizes.length], poss[i % poss.length], reps[i % reps.length], mask).then(function (id) {
          if (id) paints[i] = { type: 'IMAGE', asset: id };
        }));
      });
      /* CSS: first layer on top. Figma: last fill on top. */
      jobs = [Promise.all(jobs).then(function () { paints.slice().reverse().forEach(function (p) { if (p) node.fills.push(p); }); })];
    }
    return Promise.all(jobs).then(function () { return node; });
  }

  /* ::before / ::after become real spans for a moment so they can be measured. */
  var hideStyle = null;
  function realizePseudo(el, which) {
    var ps = getComputedStyle(el, which), content = ps.content;
    if (!content || content === 'none' || content === 'normal') return null;
    if (ps.display === 'none') return null;
    var span = document.createElement('span');
    for (var i = 0; i < ps.length; i++) { var p = ps[i]; try { span.style.setProperty(p, ps.getPropertyValue(p)); } catch (e) {} }
    span.style.setProperty('content', 'normal');
    var cn = /^counter\(([\w-]+)/.exec(content);
    if (cn) {   /* list numbers: count the items up to this one */
      var num = 0;
      for (var sib = el; sib; sib = sib.previousElementSibling) if (getComputedStyle(sib).counterIncrement.indexOf(cn[1] + ' ') === 0) num += parseInt(getComputedStyle(sib).counterIncrement.split(' ')[1], 10) || 1;
      content = '"' + num + '"';
    }
    var txt = /^["'](.*)["']$/.exec(content);
    var u = urlOf(content);
    if (txt) span.textContent = txt[1].replace(/\\([0-9a-f]{1,6})\s?/gi, function (m, h) { return String.fromCodePoint(parseInt(h, 16)); });
    if (u) { var im = document.createElement('img'); im.src = u; span.appendChild(im); }
    var id = 'fc' + (++uid);
    el.setAttribute('data-fc', id);
    if (!hideStyle) { hideStyle = document.createElement('style'); document.head.appendChild(hideStyle); }
    hideStyle.textContent += '[data-fc="' + id + '"]' + which + '{display:none!important}';
    if (which === '::before') el.insertBefore(span, el.firstChild); else el.appendChild(span);
    span.setAttribute('data-fc-pseudo', '1');
    return span;
  }
  function cleanupPseudo() {
    [].slice.call(document.querySelectorAll('[data-fc-pseudo]')).forEach(function (s) { s.remove(); });
    [].slice.call(document.querySelectorAll('[data-fc]')).forEach(function (e) { e.removeAttribute('data-fc'); });
    if (hideStyle) { hideStyle.remove(); hideStyle = null; }
  }
  function realizeAll(root) {
    var els = [root].concat([].slice.call(root.querySelectorAll('*')));
    els.forEach(function (el) {
      if (el.namespaceURI === 'http://www.w3.org/2000/svg' || /^(IMG|INPUT|TEXTAREA|SELECT|BR|SCRIPT|STYLE)$/.test(el.tagName)) return;
      realizePseudo(el, '::before'); realizePseudo(el, '::after');
    });
  }

  function iconGlyph(el, st, r) {
    var c = document.createElement('canvas');
    c.width = Math.max(1, Math.round(r.width * SCALE)); c.height = Math.max(1, Math.round(r.height * SCALE));
    var ctx = c.getContext('2d');
    ctx.font = st.fontWeight + ' ' + px(st.fontSize) * SCALE + 'px ' + st.fontFamily;
    ctx.fillStyle = st.color; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
    ctx.fillText(el.textContent.trim(), c.width / 2, c.height / 2);
    return canvasBytes(c).then(function (b) {
      return b ? { t: 'F', n: 'icon', x: r.left - rootRect.left, y: r.top - rootRect.top, w: r.width, h: r.height, fills: [{ type: 'IMAGE', asset: addPng(b) }], c: [] } : null;
    });
  }

  /* CSS paint order inside a stacking context: negative z-index, then plain
     blocks, then positioned elements (z auto/0) in DOM order, then positive z. */
  function zOf(st) {
    if (st.zIndex !== 'auto') { var n = parseInt(st.zIndex, 10) || 0; return n < 0 ? n : n === 0 ? 0.5 : n + 1; }
    return st.position !== 'static' ? 0.5 : 0;
  }

  /* Returns a list of nodes for el: one frame holding its kids, or (for
     elements with nothing to draw) its kids directly, to keep layers tidy. */
  function walk(el) {
    if (el.nodeType !== 1 || /^(SCRIPT|STYLE|LINK|META|TEMPLATE|NOSCRIPT)$/.test(el.tagName)) return Promise.resolve([]);
    var st = getComputedStyle(el), r = el.getBoundingClientRect();
    if (!visible(st, r)) return Promise.resolve([]);
    var tag = el.tagName.toLowerCase(), z = zOf(st);
    function tagZ(list) { list.forEach(function (n) { if (n.z == null) n.z = z; }); return list; }

    if (tag === 'svg') {
      /* a turned drawing measures bigger than it is: use its own size, same centre */
      var sw = r.width, sh = r.height, tf = /^matrix\(([^)]+)\)/.exec(st.transform), lw = px(st.width), lh0 = px(st.height);
      if (tf && lw && lh0) {
        var tv = tf[1].split(',').map(Number), ta = Math.atan2(tv[1], tv[0]);
        if (Math.abs(ta) > .001) { var ks = r.width / (lw * Math.abs(Math.cos(ta)) + lh0 * Math.abs(Math.sin(ta))); sw = lw * ks; sh = lh0 * ks; }
      }
      var sn = { t: 'S', n: el.getAttribute('aria-label') || nameOf(el).replace(/^svg$/, 'icon'), x: r.left + (r.width - sw) / 2 - rootRect.left, y: r.top + (r.height - sh) / 2 - rootRect.top, w: sw, h: sh, asset: addSvg(svgText(el, sw, sh)) };
      if (st.overflow === 'visible') sn.open = true;
      var so = parseFloat(st.opacity); if (so < 1) sn.o = so;
      /* an icon can sit on its own coloured disc */
      var disc = color(st.backgroundColor);
      return Promise.resolve(tagZ((disc ? [{ t: 'F', n: 'disc', x: sn.x, y: sn.y, w: sw, h: sh, fills: [{ type: 'SOLID', color: disc }], r: radii(st, sw, sh), c: [] }] : []).concat([sn], svgWords(el))));
    }
    if (tag === 'img') {
      return imgAsset(el, r.width, r.height).then(function (a) {
        if (!a) return [];
        var x = r.left - rootRect.left, y = r.top - rootRect.top;
        if (a.svg) return tagZ([{ t: 'S', n: el.alt || 'image', x: x, y: y, w: r.width, h: r.height, asset: a.svg, r: radii(st, r.width, r.height) }]);
        var f = { t: 'F', n: el.alt || 'image', x: x, y: y, w: r.width, h: r.height, fills: [{ type: 'IMAGE', asset: a.png }], c: [] };
        var rr = radii(st, r.width, r.height); if (rr.some(Boolean)) f.r = rr;
        var sk = strokes(st); if (sk) f.stroke = sk;
        return tagZ([f]);
      });
    }
    if (tag === 'canvas') {
      var cs0 = canvasSvg(el, r.width, r.height);
      if (cs0) return Promise.resolve(tagZ([{ t: 'S', n: nameOf(el), x: r.left - rootRect.left, y: r.top - rootRect.top, w: r.width, h: r.height, asset: addSvg(cs0) }]));
      if (el.__log) return Promise.resolve([]);   /* cleared: nothing on it */
      return canvasBytes(el).then(function (b) { return b ? tagZ([{ t: 'F', n: 'canvas', x: r.left - rootRect.left, y: r.top - rootRect.top, w: r.width, h: r.height, fills: [{ type: 'IMAGE', asset: addPng(b) }], c: [] }]) : []; });
    }
    if (el.children.length === 0 && el.textContent.trim() && isIconFont(st, el.textContent)) {
      return iconGlyph(el, st, r).then(function (n) { return n ? tagZ([n]) : []; });
    }

    return frameFor(el, st, r).then(function (node) {
      var kids = [];
      if (tag === 'input' && el.type === 'range') {
        /* the track is the input's own background; add the thumb where the value sits */
        var ts = getComputedStyle(el, '::-webkit-slider-thumb'), tw = px(ts.width) || 18, th = px(ts.height) || tw;
        var mn = +el.min || 0, mx = el.max === '' ? 100 : +el.max, ratio = mx > mn ? (+el.value - mn) / (mx - mn) : 0;
        var tx = r.left - rootRect.left + ratio * (r.width - tw), ty = r.top - rootRect.top + (r.height - th) / 2;
        var thumb = { t: 'F', n: 'thumb', x: tx, y: ty, w: tw, h: th, fills: [], c: [], r: [tw / 2, tw / 2, tw / 2, tw / 2] };
        var tc = color(ts.backgroundColor) || color(st.accentColor) || { r: .91, g: .2, b: .24, a: 1 };
        thumb.fills.push({ type: 'SOLID', color: tc });
        var tb = strokes(ts); if (tb) thumb.stroke = tb;
        var tfx = shadows(ts); if (tfx.length) thumb.fx = tfx;
        node.c = [thumb];
        return tagZ([node]);
      }
      if (/^(input|textarea|select)$/.test(tag)) {
        var val = tag === 'select' ? (el.selectedOptions[0] ? el.selectedOptions[0].text : '') : el.value, ph = !val && el.placeholder, txt = val || ph;
        if (txt && el.type !== 'checkbox' && el.type !== 'radio' && el.type !== 'hidden') {
          var pst = ph ? getComputedStyle(el, '::placeholder') : st;
          var ss = segStyle(pst); ss.font = fontOf(st); ss.size = px(st.fontSize);
          if (el.type === 'password') txt = txt.replace(/./g, '•');
          var ls = st.letterSpacing === 'normal' ? 0 : px(st.letterSpacing);
          if (ph) { var pls = getComputedStyle(el, '::placeholder').letterSpacing; ls = pls === 'normal' ? 0 : px(pls); }
          ss.ls = ls;
          var lh2 = px(st.fontSize) * 1.25, cx = r.left - rootRect.left + px(st.paddingLeft) + px(st.borderLeftWidth);
          kids.push({ t: 'T', n: ph ? 'placeholder' : 'value', x: cx, y: r.top - rootRect.top + (r.height - lh2) / 2, w: r.width - px(st.paddingLeft) - px(st.paddingRight), h: lh2,
                      chars: transform(txt, st), runs: scripts([{ start: 0, end: txt.length, style: ss }], txt), lh: lh2, align: st.textAlign === 'center' ? 'center' : st.textAlign === 'right' ? 'right' : 'left', multi: false });
        }
        if (el.type === 'checkbox' || el.type === 'radio') {
          /* native boxes: draw a simple box (checked = filled with the accent colour) */
          node.r = el.type === 'radio' ? [r.width / 2, r.width / 2, r.width / 2, r.width / 2] : [4, 4, 4, 4];
          if (!node.fills.length) node.fills = [{ type: 'SOLID', color: el.checked ? (color(st.accentColor) || { r: .12, g: .6, b: .33, a: 1 }) : { r: 1, g: 1, b: 1, a: 1 } }];
          if (!node.stroke) node.stroke = { color: { r: .6, g: .63, b: .66, a: 1 }, w: [1.5, 1.5, 1.5, 1.5] };
        }
        node.c = kids;
        return tagZ([node]);
      }
      var p;
      if (el.childNodes.length && inlineOnly(el) && el.textContent.trim()) {
        var tn = textNode(el, st, r);
        p = Promise.resolve(tn ? [tn] : []);
      } else {
        /* Group loose text with the inline elements next to it ("15% of <b>6,510</b>")
           so each run of words becomes one text layer and keeps its spaces. */
        var groups = [], cur = null;
        [].slice.call(el.childNodes).forEach(function (ch) {
          var inl = ch.nodeType === 3 || ch.nodeType === 1 && (function () {
            var cs = getComputedStyle(ch);
            return cs.display !== 'none' && INLINE.test(cs.display) && !/^(svg|img|input|textarea|select|button|canvas)$/i.test(ch.tagName) && !hasBox(cs) && inlineOnly(ch);
          })();
          if (inl) { if (!cur) groups.push(cur = []); cur.push(ch); } else { cur = null; if (ch.nodeType === 1) groups.push(ch); }
        });
        p = fieldGroups(groups).reduce(function (acc, g) {
          return acc.then(function (arr) {
            if (g.form) {
              return g.form.reduce(function (a2, n) { return a2.then(function (x) { return walk(n).then(function (k) { x.push(k); return x; }); }); }, Promise.resolve([])).then(function (parts) {
                return arr.concat(formGroup(g.form, parts));
              });
            }
            if (!Array.isArray(g)) return walk(g).then(function (k) { return arr.concat(k); });
            if (!g.some(function (n) { return n.nodeType === 3 && n.nodeValue.trim(); })) {
              return g.filter(function (n) { return n.nodeType === 1; }).reduce(function (a2, n) { return a2.then(function (x) { return walk(n).then(function (k) { return x.concat(k); }); }); }, Promise.resolve(arr));
            }
            /* wrap the run to measure it; a custom tag so no page CSS (".sec span") matches it */
            var sp = document.createElement('fc-t'); sp.style.display = 'inline';
            g[0].parentNode.insertBefore(sp, g[0]); g.forEach(function (n) { sp.appendChild(n); });
            var t = textNode(sp, getComputedStyle(sp), sp.getBoundingClientRect());
            g.forEach(function (n) { sp.parentNode.insertBefore(n, sp); }); sp.remove();
            return t ? arr.concat([t]) : arr;
          });
        }, Promise.resolve([]));
      }
      return p.then(function (children) {
        /* stacking: positioned kids with a higher z-index paint later */
        children = children.map(function (c, i) { return { c: c, i: i }; }).sort(function (a, b) { return (a.c.z || 0) - (b.c.z || 0) || a.i - b.i; }).map(function (o) { return o.c; });
        var draws = node.fills.length || node.stroke || node.fx || node.clip && node.r;
        if (!draws && !node.clip && node.o == null) {
          /* nothing to draw: lift kids up. A z-index here is a stacking context, so the kids take it with them. */
          if (st.zIndex !== 'auto') children.forEach(function (k) { k.z = z; });
          else if (st.position !== 'static') children.forEach(function (k) { if (!k.z) k.z = 0.5; });
          return tagZ(children);
        }
        /* Kids with a positive z-index inside a box that doesn't start its own
           stacking context paint above the box's siblings too: lift them out. */
        var context = st.zIndex !== 'auto' || parseFloat(st.opacity) < 1 || st.transform !== 'none' || st.filter !== 'none';
        var lifted = context ? [] : children.filter(function (k) { return (k.z || 0) >= 1; });
        node.c = lifted.length ? children.filter(function (k) { return lifted.indexOf(k) < 0; }) : children;
        /* overflow:hidden still clips what was lifted (rounded banner corners):
           give it a matching empty clip frame of its own */
        if (lifted.length && node.clip) {
          var zs = lifted.map(function (k) { return k.z || 0; });
          lifted = [{ t: 'F', n: node.n + ' clip', x: node.x, y: node.y, w: node.w, h: node.h, fills: [], c: lifted.map(function (k) { delete k.z; return k; }), clip: true, r: node.r, z: Math.min.apply(null, zs) }];
        }
        return tagZ([node]).concat(lifted);
      });
    });
  }

  function strip(n) { delete n.z; (n.c || []).forEach(strip); return n; }

  /* Preview: draw a captured tree as plain HTML (roughly what Figma will build). */
  function render(out, host) {
    function css(c) { return 'rgba(' + Math.round(c.r * 255) + ',' + Math.round(c.g * 255) + ',' + Math.round(c.b * 255) + ',' + c.a + ')'; }
    var urls = {};
    Object.keys(out.assets).forEach(function (id) {
      var a = out.assets[id];
      /* blob URLs in the host page's realm, so they outlive this frame */
      var W = host.ownerDocument.defaultView;
      urls[id] = a.kind === 'svg' ? 'data:image/svg+xml;charset=utf-8,' + encodeURIComponent(a.text) : W.URL.createObjectURL(new W.Blob([new W.Uint8Array(a.bytes)], { type: 'image/png' }));
    });
    function inv(m) { var a = m[0][0], b = m[0][1], c = m[0][2], d = m[1][0], e = m[1][1], f = m[1][2], det = a * e - b * d; return function (u, v) { var x = u - c, y = v - f; return [(e * x - b * y) / det, (-d * x + a * y) / det]; }; }
    function paint(f, w, h) {
      if (f.type === 'SOLID') return 'linear-gradient(' + css(f.color) + ',' + css(f.color) + ')';
      if (f.type === 'IMAGE') return 'url("' + urls[f.asset] + '") 0 0/100% 100% no-repeat';
      var st = f.stops.map(function (s) { return css(s.color) + ' ' + (s.position * 100).toFixed(1) + '%'; }).join(','), I = inv(f.transform);
      if (f.type === 'GRADIENT_LINEAR') { var p0 = I(0, 0.5), p1 = I(1, 0.5); return 'linear-gradient(' + Math.atan2((p1[0] - p0[0]) * w, -(p1[1] - p0[1]) * h) * 180 / Math.PI + 'deg,' + st + ')'; }
      var c = I(0.5, 0.5), e1 = I(1, 0.5), e2 = I(0.5, 1);
      return 'radial-gradient(' + Math.abs(e1[0] - c[0]) * w + 'px ' + Math.abs(e2[1] - c[1]) * h + 'px at ' + c[0] * 100 + '% ' + c[1] * 100 + '%,' + st + ')';
    }
    function draw(n, px, py) {
      var d = document.createElement('div'), s = d.style;
      s.position = 'absolute'; s.left = (n.x - px) + 'px'; s.top = (n.y - py) + 'px'; s.width = n.w + 'px'; s.height = n.h + 'px'; s.boxSizing = 'border-box';
      if (n.o != null) s.opacity = n.o;
      if (n.t === 'S' && n.open) { d.innerHTML = out.assets[n.asset].text; d.firstChild.style.cssText = 'display:block;width:100%;height:100%;overflow:visible'; return d; }
      if (n.t === 'S') { s.background = 'url("' + urls[n.asset] + '") 0 0/100% 100% no-repeat'; return d; }
      if (n.rot) s.transform = 'rotate(' + n.rot + 'deg)';
      if (n.t === 'T') {
        s.whiteSpace = n.multi && !n.baked ? 'pre-wrap' : 'pre'; s.textAlign = n.align; s.lineHeight = n.lh + 'px';
        n.runs.forEach(function (r) {
          var sp = document.createElement('span'), st = r.style; sp.textContent = n.chars.slice(r.start, r.end);
          sp.style.cssText = 'font-family:' + st.font.family + ';font-weight:' + st.font.weight + ';font-size:' + st.size + 'px;color:' + css(st.color) + ';letter-spacing:' + st.ls + 'px';
          d.appendChild(sp);
        });
        return d;
      }
      if (n.fills && n.fills.length) s.background = n.fills.slice().reverse().map(function (f) { return paint(f, n.w, n.h); }).join(',');
      if (n.r) s.borderRadius = n.r.map(function (v) { return v + 'px'; }).join(' ');
      var sh = [];
      if (n.stroke) { var w = n.stroke.w, sc = css(n.stroke.color); sh.push('inset 0 ' + w[0] + 'px 0 0 ' + sc, 'inset -' + w[1] + 'px 0 0 0 ' + sc, 'inset 0 -' + w[2] + 'px 0 0 ' + sc, 'inset ' + w[3] + 'px 0 0 0 ' + sc); }
      (n.fx || []).forEach(function (f) { sh.push((f.type === 'INNER_SHADOW' ? 'inset ' : '') + f.x + 'px ' + f.y + 'px ' + f.blur + 'px ' + f.spread + 'px ' + css(f.color)); });
      if (sh.length) s.boxShadow = sh.join(',');
      if (n.clip) s.overflow = 'hidden';
      (n.c || []).forEach(function (k) { d.appendChild(draw(k, n.x, n.y)); });
      return d;
    }
    host.innerHTML = '';
    var root = draw(out.tree, 0, 0); root.style.overflow = 'hidden';
    host.appendChild(root);
  }

  window.FigmaCapture = {
    render: render, record: record,
    capture: function (root) {
      root = root || document.body;
      assets = {}; uid = 0;
      var doc = root.ownerDocument;
      return (doc.fonts && doc.fonts.ready ? doc.fonts.ready : Promise.resolve()).then(function () {
        rootRect = root.getBoundingClientRect();
        realizeAll(root);
        var st = getComputedStyle(root);
        return frameFor(root, st, rootRect).then(function (top) {
          top.n = doc.title || 'Screen'; top.x = 0; top.y = 0; top.clip = true;
          if (!top.fills.length) top.fills = [{ type: 'SOLID', color: { r: 1, g: 1, b: 1, a: 1 } }];
          delete top.fx; delete top.r;   /* the phone frame's shadow/rounding stay out */
          return [].slice.call(root.childNodes).reduce(function (acc, ch) {
            return acc.then(function (arr) {
              if (ch.nodeType === 3) return arr;
              return walk(ch).then(function (k) { return arr.concat(k); });
            });
          }, Promise.resolve([])).then(function (kids) {
            top.c = kids.map(function (c, i) { return { c: c, i: i }; }).sort(function (a, b) { return (a.c.z || 0) - (b.c.z || 0) || a.i - b.i; }).map(function (o) { return o.c; });
            cleanupPseudo();
            return { tree: strip(top), assets: assets, w: rootRect.width, h: rootRect.height };
          });
        });
      }).catch(function (e) { cleanupPseudo(); throw e; });
    }
  };
})();
