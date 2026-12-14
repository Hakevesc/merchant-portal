// M-PESA Flow Import: places exported screen PNGs as one row per flow.
// Row = title card (blue, status pill, product, flow title) + steps in order.
figma.showUI(__html__, { width: 380, height: 560 });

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

function screen(flowTitle, index, label, bytes) {
  var f = figma.createFrame();
  f.name = flowTitle + ' · ' + (index < 10 ? '0' : '') + index + ' ' + label;
  f.resize(W, H);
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
    await Promise.all([
      figma.loadFontAsync({ family: 'Inter', style: 'Bold' }),
      figma.loadFontAsync({ family: 'Inter', style: 'Medium' })
    ]);
    var x0 = startX(), y = startY(), made = [], count = 0;
    for (var r = 0; r < msg.flows.length; r++) {
      var flow = msg.flows[r], x = x0;
      var card = titleCard(msg.product, flow.title, msg.status);
      card.x = x; card.y = y; figma.currentPage.appendChild(card); made.push(card);
      x += W + GAP;
      for (var s = 0; s < flow.steps.length; s++) {
        var st = flow.steps[s];
        var fr = screen(flow.title, s + 1, st.label, st.bytes);
        fr.x = x; fr.y = y; figma.currentPage.appendChild(fr); made.push(fr);
        x += W + GAP; count++;
      }
      if (msg.section) {
        var sec = figma.createSection();
        sec.name = flow.title;
        figma.currentPage.appendChild(sec);
        sec.x = x0 - 60; sec.y = y - 80;
        sec.resizeWithoutConstraints(x - x0 + 120 - GAP, H + 140);
        var rowNodes = made.slice(made.length - flow.steps.length - 1);
        for (var k = 0; k < rowNodes.length; k++) {
          var n = rowNodes[k], ax = n.x, ay = n.y;
          sec.appendChild(n); n.x = ax - sec.x; n.y = ay - sec.y;
        }
        made.splice(made.length - rowNodes.length, rowNodes.length, sec);
      }
      y += H + ROW_GAP;
    }
    figma.currentPage.selection = made;
    figma.viewport.scrollAndZoomIntoView(made);
    figma.notify('Imported ' + msg.flows.length + ' flow' + (msg.flows.length > 1 ? 's' : '') + ', ' + count + ' screens.');
    figma.ui.postMessage({ type: 'done', flows: msg.flows.length, screens: count });
  } catch (e) {
    figma.ui.postMessage({ type: 'error', message: String(e && e.message || e) });
  }
};
