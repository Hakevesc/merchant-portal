// M-PESA Flow Import: places exported screen PNGs as one row per flow.
// Row = title card (blue, status pill, product, flow title) + steps in order.
figma.showUI(__html__, { width: 380, height: 620 });

var W = 390, H = 844, GAP = 48, ROW_GAP = 240;
var BLUE = { r: 0.118, g: 0.486, b: 0.957 };   // #1E7CF4
var WHITE = { r: 1, g: 1, b: 1 };

function text(chars, size, style, color, opacity) {
  var t = figma.createText();
  t.fontName = { family: 'Inter', style: style };
  t.characters = chars;
  t.fontSize = size;
  t.fills = [{ type: 'SOLID', color: color, opacity: opacity == null ? 1 : opacity }];
  t.textAlignHorizontal = 'CENTER';
  return t;
}

function titleCard(product, title, status) {
  var f = figma.createFrame();
  f.name = product + ' — ' + title;
  f.resize(W, H);
  f.fills = [{ type: 'SOLID', color: BLUE }];
  f.layoutMode = 'VERTICAL';
  f.primaryAxisAlignItems = 'CENTER';
  f.counterAxisAlignItems = 'CENTER';
  f.itemSpacing = 14;
  f.paddingLeft = f.paddingRight = 32;
  // Keep the full 390×844: auto-layout would otherwise hug the text.
  f.primaryAxisSizingMode = 'FIXED';
  f.counterAxisSizingMode = 'FIXED';
  f.resize(W, H);

  if (status) {
    var pill = figma.createFrame();
    pill.name = 'Status';
    pill.layoutMode = 'HORIZONTAL';
    pill.primaryAxisSizingMode = 'AUTO';
    pill.counterAxisSizingMode = 'AUTO';
    pill.paddingLeft = pill.paddingRight = 12;
    pill.paddingTop = pill.paddingBottom = 5;
    pill.cornerRadius = 20;
    pill.fills = [{ type: 'SOLID', color: WHITE, opacity: 0.22 }];
    pill.appendChild(text(status.toUpperCase(), 11, 'Bold', WHITE));
    f.appendChild(pill);
  }
  f.appendChild(text(product.toUpperCase(), 12, 'Medium', WHITE, 0.85));
  var t = text(title.toUpperCase(), 26, 'Bold', WHITE);
  t.layoutAlign = 'STRETCH';
  t.textAutoResize = 'HEIGHT';
  f.appendChild(t);
  return f;
}

function screen(flowTitle, index, label, bytes, w, h) {
  var f = figma.createFrame();
  f.name = flowTitle + ' · ' + (index < 10 ? '0' : '') + index + ' ' + label;
  f.resize(w || W, h || H);   // portal pages are wider than a phone
  f.clipsContent = true;
  var img = figma.createImage(bytes);
  f.fills = [{ type: 'IMAGE', imageHash: img.hash, scaleMode: 'FILL' }];
  return f;
}

// Start under everything already on the page.
function startY() {
  var kids = figma.currentPage.children;
  if (!kids.length) return 0;
  var max = -Infinity;
  for (var i = 0; i < kids.length; i++) max = Math.max(max, kids[i].y + kids[i].height);
  return Math.round(max + ROW_GAP);
}
function startX() {
  var kids = figma.currentPage.children;
  if (!kids.length) return 0;
  var min = Infinity;
  for (var i = 0; i < kids.length; i++) min = Math.min(min, kids[i].x);
  return Math.round(min);
}

figma.ui.onmessage = async function (msg) {
  if (msg.type === 'cancel') return figma.closePlugin();
  if (msg.type !== 'import') return;
  try {
    if (msg.mode === 'design') await prepareDesign(msg.assets || {});
    await Promise.all([
      figma.loadFontAsync({ family: 'Inter', style: 'Bold' }),
      figma.loadFontAsync({ family: 'Inter', style: 'Medium' })
    ]);
    var x0 = startX(), y = startY(), made = [], count = 0;
    for (var r = 0; r < msg.flows.length; r++) {
      var flow = msg.flows[r], x = x0, rowH = H;
      var card = titleCard(msg.product, flow.title, msg.status);
      card.x = x; card.y = y; figma.currentPage.appendChild(card); made.push(card);
      x += W + GAP;
      for (var s = 0; s < flow.steps.length; s++) {
        var st = flow.steps[s];
        var fr = st.tree ? await designScreen(flow.title, s + 1, st) : screen(flow.title, s + 1, st.label, st.bytes, st.w, st.h);
        fr.x = x; fr.y = y; figma.currentPage.appendChild(fr); made.push(fr);
        figma.ui.postMessage({ type: 'progress', text: 'Building ' + flow.title + ' · ' + (s + 1) + '/' + flow.steps.length });
        x += fr.width + GAP; rowH = Math.max(rowH, fr.height); count++;
      }
      if (msg.section) {
        var sec = figma.createSection();
        sec.name = flow.title;
        figma.currentPage.appendChild(sec);
        sec.x = x0 - 60; sec.y = y - 80;
        sec.resizeWithoutConstraints(x - x0 + 120 - GAP, rowH + 140);
        var rowNodes = made.slice(made.length - flow.steps.length - 1);
        for (var k = 0; k < rowNodes.length; k++) {
          var n = rowNodes[k], ax = n.x, ay = n.y;
          sec.appendChild(n); n.x = ax - sec.x; n.y = ay - sec.y;
        }
        made.splice(made.length - rowNodes.length, rowNodes.length, sec);
      }
      y += rowH + ROW_GAP;
    }
    figma.currentPage.selection = made;
    figma.viewport.scrollAndZoomIntoView(made);
    figma.notify('Imported ' + msg.flows.length + ' flow' + (msg.flows.length > 1 ? 's' : '') + ', ' + count + ' screens.' +
      (LOST ? ' ' + LOST + ' icons or images could not be placed.' : '') + (NO_AMHARIC ? ' No Amharic font found: install Noto Sans Ethiopic.' : ''));
    figma.ui.postMessage({ type: 'done', flows: msg.flows.length, screens: count });
  } catch (e) {
    figma.ui.postMessage({ type: 'error', message: String(e && e.message || e) });
  }
};

// ---------------------------------------------------------------------------
// Design mode: rebuild a captured screen (figma-capture.js) as editable layers.
// Every icon/image comes from the zip, so nothing is fetched here.
var ASSETS = {}, IMAGE_HASH = {}, FONTS = null, FONT_PICK = {}, LOST = 0, NO_AMHARIC = false;

async function prepareDesign(assets) {
  ASSETS = assets; IMAGE_HASH = {}; FONT_PICK = {}; LOST = 0; NO_AMHARIC = false;
  if (!FONTS) {
    FONTS = {};
    var list = await figma.listAvailableFontsAsync();
    list.forEach(function (f) { (FONTS[f.fontName.family] = FONTS[f.fontName.family] || {})[f.fontName.style] = true; });
  }
}

var WEIGHT_NAMES = {
  100: ['Thin', 'Hairline'], 200: ['ExtraLight', 'Extra Light', 'Extralight', 'UltraLight'], 300: ['Light'], 400: ['Regular', 'Normal', 'Book'],
  500: ['Medium'], 600: ['SemiBold', 'Semi Bold', 'Semibold', 'DemiBold'], 700: ['Bold'], 800: ['ExtraBold', 'Extra Bold', 'Extrabold', 'Heavy'], 900: ['Black', 'Heavy']
};
// The app's font is Switzer; if it isn't installed in Figma, Inter stands in.
function pickFont(f) {
  var key = f.family + '|' + f.weight + '|' + f.italic;
  if (FONT_PICK[key]) return FONT_PICK[key];
  var w = Math.min(900, Math.max(100, Math.round(f.weight / 100) * 100));
  var order = [w, w + 100, w - 100, w + 200, w - 200, 400].filter(function (v) { return v >= 100 && v <= 900; });
  // Amharic letters: any font that has them, never Inter (it would show boxes).
  var fams = /Ethiopic/.test(f.family) ? [f.family, 'Noto Serif Ethiopic', 'Abyssinica SIL', 'Nyala', 'Ebrima', 'Kefa', 'Inter'] : [f.family, 'Switzer', 'Inter'];
  for (var i = 0; i < fams.length; i++) {
    var styles = FONTS[fams[i]];
    if (!styles) continue;
    for (var j = 0; j < order.length; j++) {
      var names = WEIGHT_NAMES[order[j]];
      for (var k = 0; k < names.length; k++) {
        var st = f.italic ? (order[j] === 400 ? 'Italic' : names[k] + ' Italic') : names[k];
        if (styles[st] && /Ethiopic/.test(f.family) && fams[i] === 'Inter') NO_AMHARIC = true;
        if (styles[st]) return (FONT_PICK[key] = { family: fams[i], style: st });
      }
    }
  }
  return (FONT_PICK[key] = { family: 'Inter', style: 'Regular' });
}

function rgb(c) { return { r: c.r, g: c.g, b: c.b }; }
function paintsOf(fills) {
  return (fills || []).map(function (f) {
    if (f.type === 'SOLID') return { type: 'SOLID', color: rgb(f.color), opacity: f.color.a };
    if (f.type === 'IMAGE') {
      var a = ASSETS[f.asset];
      if (!a || !a.bytes) { LOST++; return null; }
      if (!IMAGE_HASH[f.asset]) IMAGE_HASH[f.asset] = figma.createImage(a.bytes).hash;
      return { type: 'IMAGE', imageHash: IMAGE_HASH[f.asset], scaleMode: 'FILL' };
    }
    return { type: f.type, gradientTransform: f.transform, gradientStops: f.stops.map(function (s) { return { position: s.position, color: s.color }; }) };
  }).filter(Boolean);
}
function decorate(node, n) {
  if (n.r) { node.topLeftRadius = n.r[0]; node.topRightRadius = n.r[1]; node.bottomRightRadius = n.r[2]; node.bottomLeftRadius = n.r[3]; }
  if (n.stroke) {
    node.strokes = [{ type: 'SOLID', color: rgb(n.stroke.color), opacity: n.stroke.color.a }];
    node.strokeAlign = 'INSIDE';
    var w = n.stroke.w;
    if (w[0] === w[1] && w[1] === w[2] && w[2] === w[3]) node.strokeWeight = w[0];
    else { node.strokeTopWeight = w[0]; node.strokeRightWeight = w[1]; node.strokeBottomWeight = w[2]; node.strokeLeftWeight = w[3]; }
  }
  if (n.stroke && n.stroke.dash) node.dashPattern = [4, 4];
  var fx = (n.fx || []).map(function (e) {
    return { type: e.type, color: e.color, offset: { x: e.x, y: e.y }, radius: e.blur, spread: e.spread, visible: true, blendMode: 'NORMAL' };
  });
  if (n.bgBlur) fx.push({ type: 'BACKGROUND_BLUR', radius: n.bgBlur, visible: true });
  if (fx.length) node.effects = fx;
  if (n.o != null) node.opacity = n.o;
}

async function buildText(n, parent, px, py) {
  var t = figma.createText();
  parent.appendChild(t);
  var fonts = n.runs.map(function (r) { return pickFont(r.style.font); });
  var uniq = {};
  fonts.forEach(function (f) { uniq[f.family + '|' + f.style] = f; });
  await Promise.all(Object.keys(uniq).map(function (k) { return figma.loadFontAsync(uniq[k]); }));
  t.fontName = fonts[0];
  t.characters = n.chars;
  n.runs.forEach(function (r, i) {
    if (r.end <= r.start) return;
    t.setRangeFontName(r.start, r.end, fonts[i]);
    t.setRangeFontSize(r.start, r.end, Math.max(1, r.style.size));
    t.setRangeFills(r.start, r.end, [{ type: 'SOLID', color: rgb(r.style.color), opacity: r.style.color.a }]);
    if (r.style.ls) t.setRangeLetterSpacing(r.start, r.end, { value: r.style.ls, unit: 'PIXELS' });
    if (r.style.u || r.style.s) t.setRangeTextDecoration(r.start, r.end, r.style.u ? 'UNDERLINE' : 'STRIKETHROUGH');
  });
  t.lineHeight = { value: n.lh, unit: 'PIXELS' };
  t.textAlignHorizontal = n.align === 'center' ? 'CENTER' : n.align === 'right' ? 'RIGHT' : 'LEFT';
  t.name = n.nm || n.chars.slice(0, 40);
  if (n.multi && !n.baked) {
    t.textAutoResize = 'HEIGHT';
    t.resize(Math.max(1, n.w + 1), Math.max(1, n.h));
    t.x = n.x - px; t.y = n.y - py;
  } else {
    // Single line: let Figma size it, then pin the side the text was aligned to.
    t.textAutoResize = 'WIDTH_AND_HEIGHT';
    var left = n.x - px;
    t.x = n.align === 'center' ? left + n.w / 2 - t.width / 2 : n.align === 'right' ? left + n.w - t.width : left;
    // Lines already broken where the browser broke them: keep them, pin the top.
    t.y = n.multi ? n.y - py : n.y - py + (n.h - t.height) / 2;
  }
  if (n.o != null && n.o < 1) t.opacity = n.o;
  if (n.rot) {   // a label turned with its drawing: same centre, same angle
    var a = n.rot * Math.PI / 180, c = Math.cos(a), s = Math.sin(a), cx = n.x - px + n.w / 2, cy = n.y - py + n.h / 2, tw = t.width / 2, th = t.height / 2;
    t.relativeTransform = [[c, -s, cx - c * tw + s * th], [s, c, cy - s * tw - c * th]];
  }
  return t;
}

// A form field: title, field and message under each other with auto layout. The
// width stays; the height follows, so a longer message pushes nothing out.
function stack(f, n) {
  f.layoutMode = 'VERTICAL';
  f.itemSpacing = n.al.gap;
  f.paddingTop = n.al.top || 0;
  f.paddingBottom = f.paddingLeft = f.paddingRight = 0;
  f.primaryAxisAlignItems = 'MIN';
  var mid = n.x + n.w / 2;
  f.counterAxisAlignItems = n.c.every(function (k) { return k.t === 'T' ? k.align === 'center' : Math.abs(k.x + k.w / 2 - mid) < 1.5; }) ? 'CENTER' : 'MIN';
  f.counterAxisSizingMode = 'FIXED';
  f.resize(Math.max(0.01, n.w), Math.max(0.01, n.h));
  f.primaryAxisSizingMode = 'AUTO';
}

async function buildNode(n, parent, px, py) {
  if (n.t === 'T') return buildText(n, parent, px, py);
  if (n.t === 'S') {
    var a = ASSETS[n.asset], v = null;
    try { v = a && a.text ? figma.createNodeFromSvg(a.text) : null; } catch (e) { v = null; }
    if (!v) { LOST++; return null; }
    parent.appendChild(v);
    v.name = n.n || 'icon';
    v.x = n.x - px; v.y = n.y - py;
    if (Math.abs(v.width - n.w) > 0.5 || Math.abs(v.height - n.h) > 0.5) v.resize(Math.max(0.01, n.w), Math.max(0.01, n.h));
    v.fills = [];
    if (n.open) v.clipsContent = false;   // parts drawn past the edge stay visible
    if (n.o != null) v.opacity = n.o;
    return v;
  }
  var f = figma.createFrame();
  parent.appendChild(f);
  f.name = n.n || 'frame';
  f.resize(Math.max(0.01, n.w), Math.max(0.01, n.h));
  f.x = n.x - px; f.y = n.y - py;
  f.fills = paintsOf(n.fills);
  f.clipsContent = !!n.clip;
  decorate(f, n);
  if (n.al) stack(f, n);
  for (var i = 0; i < (n.c || []).length; i++) {
    var kid = await buildNode(n.c[i], f, n.x, n.y);
    // a field as wide as its group follows the group when it is made wider
    if (n.al && kid && Math.abs(n.c[i].w - n.w) < 1 && (n.c[i].t === 'F' || n.c[i].multi)) kid.layoutAlign = 'STRETCH';
  }
  return f;
}

async function designScreen(flowTitle, index, step) {
  var page = figma.createFrame();
  page.name = flowTitle + ' · ' + (index < 10 ? '0' : '') + index + ' ' + step.label;
  page.resize(step.w || W, step.h || H);
  page.fills = paintsOf(step.tree.fills);
  page.clipsContent = true;
  var kids = step.tree.c || [];
  for (var i = 0; i < kids.length; i++) await buildNode(kids[i], page, 0, 0);
  return page;
}
