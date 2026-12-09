/* Cash In / Cash Out (CICO) for unified merchants and agents.
   PRD: Unified Merchant or Agent CICO Service Enhancement v2.1 (Nov 26, 2026).
   Shared pieces: the red merchant top, confirm and success cards, demo data
   and the left-side flow links. Balance lives in TX.state (tx.js). */
window.CO = (function () {
  var KEY = 'co_state_v1';
  var MERCHANT = { name: 'LONDON CAFE -LC', short: 'LC', op: '26172617-PRIMARY OPERATOR', biz: '344100' };
  var LIMIT = 50000;

  function load() { try { var s = JSON.parse(sessionStorage.getItem(KEY) || 'null'); if (s) return s; } catch (e) {} return { cashouts: [] }; }
  var state = load();
  function save() { try { sessionStorage.setItem(KEY, JSON.stringify(state)); } catch (e) {} }

  /* PRD section 9 messages, word for word. */
  var MSG = {
    invalidQr: 'Invalid QR code. Please scan a valid M-PESA QR code.',
    usedQr: 'This QR request has already been processed.',
    lowWorking: 'Insufficient Working Account balance to process this deposit.',
    agentOff: 'Your account is not authorized to perform this transaction.',
    lowCustomer: 'Insufficient customer wallet balance to process this withdrawal.',
    limit: 'Transaction limit exceeded. Please check the applicable limits.',
    failed: 'Transaction failed. Please try again later.',
    unavailable: 'Service temporarily unavailable. Please try again later.',
    vInvalid: 'Invalid voucher code. Please check and try again.',
    vExpiredNR: 'This voucher has expired. Please request a new voucher.',
    vExpired: 'This voucher has expired. Please ask the customer to generate a new voucher.',
    vUsed: 'This voucher has already been used.'
  };

  /* Demo vouchers: 6 digits. 000000 invalid, 111111 expired,
     222222 used, 333333 customer short of money (withdrawal). */
  function voucher(code, kind) {
    if (!/^\d{6}$/.test(code)) return { err: MSG.vInvalid };
    if (code === '000000') return { err: MSG.vInvalid };
    if (code === '111111') return { err: kind === 'nonreg' ? MSG.vExpiredNR : MSG.vExpired };
    if (code === '222222') return { err: MSG.vUsed };
    var n = 0; for (var i = 0; i < code.length; i++) n = (n * 7 + +code[i]) % 997;
    var amount = [500, 1000, 1500, 2000, 2500, 3000, 5000][n % 7];
    var phone = '0711' + code;   /* Safaricom 07 numbers; last 3 digits = last 3 of the code */
    var how = kind === 'nonreg' ? 'Sent by an M-PESA customer' : (+code[7] % 2 ? 'Location · near your shop' : 'Short code · ' + MERCHANT.biz);
    var left = 1 + n % 23, exp = new Date(Date.now() + left * 3600000);
    var expires = 'Today ' + exp.toTimeString().slice(0, 5) + ' (' + left + ' h left)';
    if (exp.getDate() !== new Date().getDate()) expires = 'Tomorrow ' + exp.toTimeString().slice(0, 5) + ' (' + left + ' h left)';
    return { amount: amount, phone: phone, name: TX.personName(phone) || 'Selam Haile', ref: 'V' + code.slice(2), short: code === '333333', how: how, expires: expires };
  }

  function initials(n) { return TX.initials(n); }
  function masked(m) { return m.slice(0, 4) + ' ••• ' + m.slice(-3); }

  /* Red top with the merchant (Request to Pay style). */
  function hero(title, onClose) {
    var el = document.createElement('div');
    el.className = 'co-hero';
    el.innerHTML = '<div class="co-bar"><button class="co-x" type="button" aria-label="Close"><svg viewBox="0 0 24 24"><path d="M6 6l12 12M18 6 6 18"/></svg></button><span>' + title + '</span></div>' +
      '<div class="co-av">' + MERCHANT.short + '</div><div class="co-name">' + MERCHANT.name + '</div><span class="co-op">' + MERCHANT.op + '</span>';
    el.querySelector('.co-x').onclick = onClose;
    return el;
  }

  var PEN = '<svg viewBox="0 0 24 24"><path d="M4 20h4L19 9l-4-4L4 16z"/><path d="m13.5 6.5 4 4"/></svg>';
  var BACK = '<svg viewBox="0 0 24 24"><path d="M19 12H5M11 6l-6 6 6 6"/></svg>';
  var CHECK = '<svg viewBox="0 0 24 24"><path d="m5 12 5 5 9-10"/></svg>';
  var X = '<svg viewBox="0 0 24 24"><path d="M6 6l12 12M18 6 6 18"/></svg>';

  /* Rows: [label, value, editKey?, cls?]. */
  function rows(list) {
    return list.map(function (r) {
      return '<div class="co-li"><div class="grow"><div class="k">' + r[0] + '</div><div class="v' + (r[3] ? ' ' + r[3] : '') + '">' + r[1] + '</div></div>' +
        (r[2] ? '<button class="co-edit" type="button" data-edit="' + r[2] + '" aria-label="Edit ' + r[0] + '">' + PEN + '</button>' : '') + '</div>';
    }).join('');
  }

  /* Confirm: white page, big title, card with the customer and edit buttons. */
  function confirmView(host, o) {
    host.innerHTML = '<div class="co-head"><button type="button" data-back aria-label="Back">' + BACK + '</button><span></span><span></span></div>' +
      '<div class="co-title">' + o.title + '</div>' +
      '<div class="co-sum"><div class="band"></div><div class="cav">' + initials(o.name) + '</div>' + rows(o.rows) + '</div>';
    host.querySelector('[data-back]').onclick = o.onBack;
    host.querySelectorAll('[data-edit]').forEach(function (b) { b.onclick = function () { o.onEdit(b.dataset.edit); }; });
    /* The cash check sits with the Confirm button so the condition is right where it's needed. */
    o.foot((o.cashCheck ? '<label class="consent" style="margin:0 2px 12px"><input type="checkbox" id="coCash"><span>' + o.cashCheck + '</span></label>' : '') +
      '<button class="btn btn-primary" id="coGo"' + (o.cashCheck ? ' disabled' : '') + '>Confirm</button>');
    if (o.cashCheck) document.getElementById('coCash').onchange = function () { document.getElementById('coGo').disabled = !this.checked; };
    document.getElementById('coGo').onclick = function () {
      CR.askPin({ title: 'Enter PIN', sub: 'Confirm transaction by entering your PIN', onOk: o.onPin });
    };
  }

  /* Success or failure card. */
  function resultView(host, o) {
    host.innerHTML = '<div class="co-head"><span></span><span></span><span></span></div>' +
      '<div class="co-title">' + o.title + '</div>' +
      '<div class="co-sum"><div class="ok' + (o.bad ? ' bad' : '') + '"><div class="ring">' + (o.bad ? X : CHECK) + '</div><b>' + o.message + '</b></div>' +
      (o.name ? '<div class="band" style="height:46px"></div><div class="cav" style="margin-top:-34px">' + initials(o.name) + '</div>' : '') +
      (o.note ? '<div class="co-give">' + o.noteIcon + '<span>' + o.note + '</span></div>' : '') +
      rows(o.rows || []) + '</div>';
    o.foot(o.buttons);
  }
  var CASH_IC = '<svg viewBox="0 0 24 24"><rect x="2.5" y="6" width="19" height="12" rx="2.5"/><circle cx="12" cy="12" r="2.6"/><path d="M6 9.5v5M18 9.5v5"/></svg>';

  /* Left-side flow links (desktop only), with the demo values. */
  var FLOWS = [
    ['Start', [['co-home.html', 'Cash In / Cash Out menu'], ['co-home.html?agent=off', 'Agent not authorized']]],
    ['Cash In', [['co-flow.html?f=ci-qr', 'Scan QR · amount in QR'], ['co-flow.html?f=ci-qr&qr=open', 'Scan QR · agent enters amount'], ['co-flow.html?f=ci-qr&qr=invalid', 'Scan QR · invalid QR'],
      ['co-flow.html?f=ci-msisdn', 'Mobile number'], ['co-flow.html?f=ci-voucher', 'Customer voucher']]],
    ['Cash Out', [['co-qr.html', 'Show my QR (customer scans)'], ['co-flow.html?f=co-voucher', 'Customer voucher'], ['co-flow.html?f=co-nonreg', 'Non-registered voucher']]]
  ];
  function flowPanel() {
    if (document.getElementById('coFlows') || window.frameElement) return;
    var here = location.pathname.split('/').pop() + location.search;
    var el = document.createElement('aside');
    el.id = 'coFlows';
    el.innerHTML = '<div class="tf-title">CICO flows</div>' + FLOWS.map(function (g) {
      return '<div class="tf-group">' + g[0] + '</div>' + g[1].map(function (f) {
        return '<a class="tf-link' + (here === f[0] ? ' on' : '') + '" href="' + f[0] + '">' + f[1] + '</a>';
      }).join('');
    }).join('') +
      '<div class="tf-note"><b>Demo values</b>Vouchers: 6 digits. 000000 invalid · 111111 expired · 222222 used · 333333 customer short (withdraw).<br>Cash Out voucher: last 3 digits = last 3 of the code.<br>Amount over 50,000: limit · 777: service down · 999: failed.</div>' +
      '<button class="tf-reset" type="button">Reset demo data</button>';
    document.documentElement.appendChild(el);
    el.querySelector('.tf-reset').onclick = function () { sessionStorage.removeItem(KEY); sessionStorage.removeItem('tx_state_v1'); location.reload(); };
    var css = document.createElement('style');
    css.textContent = '#coFlows{position:fixed;left:28px;top:50%;transform:translateY(-50%);z-index:1000;width:230px;max-height:92vh;overflow:auto;padding:14px;border-radius:18px;background:rgba(255,255,255,.96);box-shadow:0 18px 40px rgba(0,0,0,.25);font-family:Switzer,Inter,sans-serif}' +
      '#coFlows .tf-title{font-size:11px;font-weight:800;letter-spacing:.6px;text-transform:uppercase;color:#6b7280}' +
      '#coFlows .tf-group{font-size:10.5px;font-weight:800;color:#1b7341;text-transform:uppercase;letter-spacing:.4px;margin:12px 0 4px}' +
      '#coFlows .tf-link{display:block;padding:7px 10px;border-radius:10px;font-size:12.5px;font-weight:600;color:#16181d;text-decoration:none}' +
      '#coFlows .tf-link:hover{background:#f3f4f6}#coFlows .tf-link.on{background:#e8f7ee;color:#1b7341}' +
      '#coFlows .tf-note{margin-top:12px;padding:10px;border-radius:10px;background:#f7f8fa;font-size:10.5px;line-height:1.5;color:#4b5563}#coFlows .tf-note b{display:block;color:#16181d;margin-bottom:2px}' +
      '#coFlows .tf-reset{margin-top:10px;width:100%;padding:8px;border:1px solid #e5e7eb;border-radius:10px;background:#fff;font-size:11.5px;font-weight:700;color:#6b7280;cursor:pointer}' +
      '@media (max-width:900px){#coFlows{display:none}}';
    document.head.appendChild(css);
  }
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', flowPanel); else flowPanel();

  return {
    state: state, save: save, MERCHANT: MERCHANT, LIMIT: LIMIT, MSG: MSG, voucher: voucher, masked: masked, hero: hero,
    confirmView: confirmView, resultView: resultView, CASH_IC: CASH_IC
  };
})();
