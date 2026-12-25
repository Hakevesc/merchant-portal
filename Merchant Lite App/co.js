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


  return {
    state: state, save: save, MERCHANT: MERCHANT, LIMIT: LIMIT, MSG: MSG, voucher: voucher, masked: masked, hero: hero,
    confirmView: confirmView, resultView: resultView, CASH_IC: CASH_IC
  };
})();
